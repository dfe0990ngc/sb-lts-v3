#!/usr/bin/env python3
"""
Import tagged Paperless-ngx documents into the SB Legislative Tracking document library.

Example:
  python scripts/import_paperless_documents.py

Requires the `requests` Python package:
  pip install -r scripts/requirements-import.txt
"""

import argparse
import json
import os
import sys
import unicodedata
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import urljoin

import requests


def load_env_file(path):
    env_path = Path(path)
    if not env_path.exists():
        return

    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip("\"'")
        if key and key not in os.environ:
            os.environ[key] = value


def env_bool(name, default=False):
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def normalize(value):
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode()
    return "".join(char.lower() if char.isalnum() else " " for char in text).split()


def normalized_text(value):
    return " ".join(normalize(value))


def compact(value):
    return "".join(normalize(value))


def parse_created_date(value):
    if not value:
        return None

    text = str(value).strip()
    if len(text) >= 10:
        candidate = text[:10]
        try:
            datetime.strptime(candidate, "%Y-%m-%d")
            return candidate
        except ValueError:
            pass

    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).date().isoformat()
    except ValueError:
        return None


def map_document_type(value):
    compact_value = compact(value)
    if "committeereport" in compact_value:
        return "committee_report"
    if "ordinance" in compact_value:
        return "signed_ordinance"
    if "resolution" in compact_value:
        return "signed_resolution"
    return "other"


def progress_bar(completed, total, width=30):
    if total <= 0:
        return "[" + ("-" * width) + "]"
    filled = int(width * completed / total)
    return "[" + ("#" * filled) + ("-" * (width - filled)) + "]"


class Importer:
    def __init__(self, args):
        self.paperless_url = args.paperless_url.rstrip("/") + "/"
        self.directus_url = args.directus_url.rstrip("/")
        self.paperless_token = args.paperless_token
        self.directus_token = args.directus_token
        self.tag_id = args.tag_id
        self.remove_tag = args.remove_tag
        self.state_path = Path(args.state)
        self.dry_run = args.dry_run
        self.page_size = args.page_size
        self.state = self.load_state()
        self.session = requests.Session()
        self.paperless_headers = {
            "Authorization": f"Token {self.paperless_token}",
            "Accept": "application/json",
        }
        self.directus_headers = {
            "Authorization": f"Bearer {self.directus_token}",
        }
        self.members = None
        self.document_types = {}
        self.custom_field_names = None

    def load_state(self):
        if not self.state_path.exists():
            return {
                "version": 1,
                "processed": {},
                "total": 0,
                "success": 0,
                "failed": 0,
            }
        try:
            state = json.loads(self.state_path.read_text(encoding="utf-8"))
            state.setdefault("processed", {})
            state.setdefault("total", 0)
            state.setdefault("success", 0)
            state.setdefault("failed", 0)
            return state
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"State file is invalid JSON: {self.state_path}: {exc}") from exc

    def save_state(self):
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.state_path.with_suffix(self.state_path.suffix + ".tmp")
        temporary.write_text(json.dumps(self.state, indent=2, ensure_ascii=False), encoding="utf-8")
        temporary.replace(self.state_path)

    def paperless_get(self, path, params=None, allow_json=True):
        url = urljoin(self.paperless_url, path.lstrip("/"))
        response = self.session.get(url, headers=self.paperless_headers, params=params, timeout=60)
        response.raise_for_status()
        return response.json() if allow_json else response

    def directus_request(self, method, path, **kwargs):
        url = f"{self.directus_url}{path}"
        headers = dict(self.directus_headers)
        headers.update(kwargs.pop("headers", {}))
        response = self.session.request(method, url, headers=headers, timeout=120, **kwargs)
        if response.status_code == 204:
            return None
        try:
            payload = response.json()
        except requests.JSONDecodeError:
            payload = {}
        if not response.ok:
            message = (
                payload.get("errors", [{}])[0].get("message")
                if isinstance(payload.get("errors"), list)
                else None
            )
            raise RuntimeError(message or f"{method} {path} failed ({response.status_code}): {response.text[:300]}")
        return payload.get("data", payload)

    def list_documents(self):
        page = 1
        while True:
            payload = self.paperless_get(
                "/api/documents/",
                params={
                    "tags__id": self.tag_id,
                    "ordering": "id",
                    "page": page,
                    "page_size": self.page_size,
                },
            )
            results = payload.get("results", [])
            for document in results:
                yield document

            if not payload.get("next"):
                break
            page += 1

    def fetch_document_detail(self, document_id):
        return self.paperless_get(f"/api/documents/{document_id}/")

    def get_document_type_name(self, document):
        document_type = document.get("document_type")
        if isinstance(document_type, dict):
            return document_type.get("name") or document_type.get("title")
        if document_type:
            if document_type in self.document_types:
                return self.document_types[document_type]
            try:
                payload = self.paperless_get(f"/api/document_types/{document_type}/")
                name = payload.get("name") or payload.get("title")
                self.document_types[document_type] = name
                return name
            except requests.RequestException:
                return str(document_type)
        return None

    def get_custom_fields(self, document):
        custom_fields = document.get("custom_fields")
        if not isinstance(custom_fields, list):
            return {}

        field_values = {}
        for item in custom_fields:
            if not isinstance(item, dict):
                continue
            field = item.get("field")
            name = None
            if isinstance(field, dict):
                name = field.get("name")
            elif isinstance(field, (int, str)):
                if self.custom_field_names is None:
                    self.load_custom_field_names()
                name = self.custom_field_names.get(str(field))
            if name:
                field_values[name.lower().replace(" ", "_")] = item.get("value")
        return field_values

    def load_custom_field_names(self):
        self.custom_field_names = {}
        try:
            payload = self.paperless_get(
                "/api/custom_fields/",
                params={"page_size": 1000},
            )
            results = payload.get("results", []) if isinstance(payload, dict) else payload
            for field in results:
                if isinstance(field, dict) and field.get("id") is not None:
                    self.custom_field_names[str(field["id"])] = field.get("name") or str(field["id"])
        except requests.RequestException:
            return

    def get_paperless_field(self, document, names):
        custom_fields = self.get_custom_fields(document)
        for name in names:
            normalized_name = name.lower().replace(" ", "_")
            if normalized_name in custom_fields:
                value = custom_fields[normalized_name]
                if value not in (None, ""):
                    return value
            if name in document and document[name] not in (None, ""):
                return document[name]
            snake_name = name.lower().replace("-", "_")
            if snake_name in document and document[snake_name] not in (None, ""):
                return document[snake_name]
        return None

    def load_members(self):
        if self.members is not None:
            return
        rows = self.directus_request(
            "GET",
            "/items/lt_members",
            params={"fields": "id,full_name", "limit": -1},
        )
        self.members = rows if isinstance(rows, list) else []

    def find_author_id(self, author_name):
        if not author_name:
            return None
        self.load_members()
        target = normalized_text(author_name)
        if not target:
            return None

        for member in self.members:
            if normalized_text(member.get("full_name")) == target:
                return member["id"]

        for member in self.members:
            member_name = normalized_text(member.get("full_name"))
            if target in member_name or member_name in target:
                return member["id"]
        return None

    def download_pdf(self, document_id):
        response = self.session.get(
            urljoin(self.paperless_url, f"/api/documents/{document_id}/download/"),
            headers=self.paperless_headers,
            timeout=300,
        )
        response.raise_for_status()
        return response.content

    def safe_filename(self, document, title):
        filename = re.sub(r'[<>:"/\\|?*\x00-\x1F]', "-", str(title or "").strip())
        filename = re.sub(r"\s+", " ", filename).strip(" .")
        if not filename:
            filename = f"paperless-{document['id']}"
        if filename.lower().endswith(".pdf"):
            filename = filename[:-4]
        return f"{filename}.pdf"

    def upload_file(self, filename, content, title):
        if self.dry_run:
            return "DRY-RUN-FILE-ID"

        response = self.session.post(
            f"{self.directus_url}/files",
            headers=self.directus_headers,
            data={"title": title},
            files={"file": (filename, content, "application/pdf")},
            timeout=300,
        )
        try:
            payload = response.json()
        except requests.JSONDecodeError:
            payload = {}
        if not response.ok:
            message = (
                payload.get("errors", [{}])[0].get("message")
                if isinstance(payload.get("errors"), list)
                else None
            )
            raise RuntimeError(message or f"Directus file upload failed ({response.status_code}): {response.text[:300]}")
        return payload["data"]["id"]

    def create_document(self, payload):
        if self.dry_run:
            return "DRY-RUN-DOCUMENT-ID"
        return self.directus_request("POST", "/items/lt_documents", json=payload)

    def remove_paperless_tag(self, document_id, tags):
        if self.dry_run:
            return
        remaining = [tag for tag in tags if str(tag) != str(self.tag_id)]
        response = self.session.patch(
            urljoin(self.paperless_url, f"/api/documents/{document_id}/"),
            headers=self.paperless_headers,
            json={"tags": remaining},
            timeout=60,
        )
        response.raise_for_status()

    def print_progress(self, completed, total, successes, failures):
        print(
            f"\r{progress_bar(completed, total)} "
            f"{completed}/{total} processed | {successes} imported | {failures} failed",
            end="",
            flush=True,
        )

    def run(self):
        print(f"Tag to process: {self.tag_id}")
        print(f"Paperless: {self.paperless_url}")
        print(f"Directus: {self.directus_url}")
        print(f"Remove tag on success: {'yes' if self.remove_tag else 'no'}")
        print(f"Dry run: {'yes' if self.dry_run else 'no'}")
        print(f"Resume state: {self.state_path}")

        document_list = list(self.list_documents())
        total = len(document_list)
        self.state["total"] = total
        self.save_state()
        successes = self.state["success"]
        failures = self.state["failed"]

        for index, summary in enumerate(document_list, start=1):
            document_id = str(summary["id"])
            record = self.state["processed"].get(document_id)

            if record and record.get("completed"):
                if record.get("directus_id") and not self.dry_run:
                    successes = max(successes, sum(
                        1 for item in self.state["processed"].values()
                        if item.get("completed")
                    ))
                self.print_progress(index, total, successes, failures)
                continue

            try:
                document = self.fetch_document_detail(document_id)

                if record and record.get("directus_id"):
                    directus_id = record["directus_id"]
                else:
                    title = str(document.get("title") or summary.get("title") or f"Paperless Document {document_id}").strip()
                    created = parse_created_date(document.get("created") or summary.get("created"))
                    content = document.get("content") or ""

                    author_name = self.get_paperless_field(
                        document,
                        ["document_author", "Document Author", "author", "correspondent"],
                    )
                    if isinstance(author_name, dict):
                        author_name = author_name.get("name") or author_name.get("title")
                    author_id = self.find_author_id(author_name)

                    type_value = self.get_paperless_field(
                        document,
                        ["document_type", "Document Type", "type"],
                    )
                    if isinstance(type_value, dict):
                        type_value = type_value.get("name") or type_value.get("title")
                    elif str(type_value or "").strip().isdigit():
                        type_value = self.get_document_type_name(
                            {"document_type": int(type_value)}
                        )
                    else:
                        type_value = type_value or self.get_document_type_name(document)

                    doc_type = map_document_type(type_value)
                    pdf_content = self.download_pdf(document_id)
                    filename = self.safe_filename(document, title)
                    file_id = self.upload_file(filename, pdf_content, title)

                    payload = {
                        "title": title,
                        "doc_type": doc_type,
                        "confidentiality": "internal",
                        "status": "final",
                        "version_no": 1,
                        "is_current": True,
                        "document_date": created,
                        "extracted_text": str(content or ""),
                        "file": file_id,
                        "measure": None,
                        "session": None,
                        "committee": None,
                        "barangay_submission": None,
                        "ngo_application": None,
                    }
                    if author_id:
                        payload["author"] = author_id

                    created_document = self.create_document(payload)
                    directus_id = (
                        created_document["id"]
                        if isinstance(created_document, dict) and created_document.get("id")
                        else created_document
                    )
                    record = {
                        "paperless_id": int(document_id),
                        "directus_id": directus_id,
                        "title": title,
                        "document_type": doc_type,
                        "document_date": created,
                        "completed": False,
                        "error": None,
                    }
                    self.state["processed"][document_id] = record
                    self.save_state()

                if self.remove_tag:
                    tags = document.get("tags") or []
                    self.remove_paperless_tag(document_id, tags)

                record["completed"] = True
                record["error"] = None
                self.state["processed"][document_id] = record
                successes += 1
                self.state["success"] = successes
                self.save_state()

            except requests.RequestException as exc:
                failures += 1
                self.state["failed"] = failures
                self.state["processed"][document_id] = {
                    **(record or {}),
                    "paperless_id": int(document_id),
                    "completed": False,
                    "error": str(exc),
                }
                self.save_state()
                print()
                print(f"FAILED Paperless {document_id}: {exc}")
            except Exception as exc:
                failures += 1
                self.state["failed"] = failures
                self.state["processed"][document_id] = {
                    **(record or {}),
                    "paperless_id": int(document_id),
                    "completed": False,
                    "error": str(exc),
                }
                self.save_state()
                print()
                print(f"FAILED Paperless {document_id}: {exc}")

            self.print_progress(index, total, successes, failures)

        print()
        print(f"Finished. Successes: {successes}; failures: {failures}")
        print(f"State saved at: {self.state_path}")


def build_parser():
    parser = argparse.ArgumentParser(
        description="Import tagged Paperless-ngx documents into Directus lt_documents."
    )
    parser.add_argument("--paperless-url")
    parser.add_argument("--paperless-token", default=os.environ.get("PAPERLESS_API_TOKEN"))
    parser.add_argument("--tag-id", type=int, default=0)
    parser.add_argument("--directus-url")
    parser.add_argument("--directus-token", default=os.environ.get("DIRECTUS_TOKEN"))
    parser.add_argument("--remove-tag", action=argparse.BooleanOptionalAction,
                        default=env_bool("REMOVE_TAG_ON_SUCCESS", True))
    parser.add_argument("--state", default=os.environ.get("IMPORT_STATE_FILE", "scripts/.paperless-import-state.json"))
    parser.add_argument("--page-size", type=int, default=int(os.environ.get("PAPERLESS_PAGE_SIZE", "100") or "100"))
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--env-file", default=".env")
    return parser


def main():
    parser = build_parser()
    args = parser.parse_args()

    load_env_file(args.env_file)

    # Reload environment values after loading the env file.
    args.paperless_url = args.paperless_url or os.environ.get("PAPERLESS_URL", "http://localhost:8010")
    args.paperless_token = args.paperless_token or os.environ.get("PAPERLESS_API_TOKEN")
    args.directus_token = args.directus_token or os.environ.get("DIRECTUS_TOKEN")
    args.directus_url = args.directus_url or os.environ.get("DIRECTUS_URL", "http://localhost:8055")
    if args.tag_id == 0:
        args.tag_id = int(os.environ.get("PAPERLESS_TAG_ID", "0") or "0")
    if "REMOVE_TAG_ON_SUCCESS" in os.environ:
        args.remove_tag = env_bool("REMOVE_TAG_ON_SUCCESS", args.remove_tag)

    if not args.paperless_token:
        parser.error("PAPERLESS_API_TOKEN or --paperless-token is required")
    if not args.directus_token:
        parser.error("DIRECTUS_TOKEN or --directus-token is required")
    if args.tag_id <= 0:
        parser.error("PAPERLESS_TAG_ID or --tag-id is required")

    importer = Importer(args)
    try:
        importer.run()
    except KeyboardInterrupt:
        importer.save_state()
        print("\nInterrupted. Progress is saved. Re-run the same command to resume.")
        return 130
    except Exception as exc:
        importer.save_state()
        print(f"\nImport stopped: {exc}", file=sys.stderr)
        print(f"Progress is saved at: {importer.state_path}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
