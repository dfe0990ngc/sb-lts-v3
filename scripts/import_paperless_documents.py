#!/usr/bin/env python3
"""
Import Paperless-ngx documents into the SB Legislative Tracking document library.

Example:
  python scripts/import_paperless_documents.py

Requires the `requests` Python package:
  pip install -r scripts/requirements-import.txt
"""

import argparse
import hashlib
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


def normalize(value):
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode()
    return "".join(char.lower() if char.isalnum() else " " for char in text).split()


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
        if self.dry_run:
            return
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

    def list_directus_documents(self):
        documents = []
        offset = 0
        page_size = 500
        while True:
            page = self.directus_request(
                "GET",
                "/items/lt_documents",
                params={
                    "fields": "id,paperless_id,title,doc_type,document_date",
                    "limit": page_size,
                    "offset": offset,
                },
            )
            if not isinstance(page, list):
                raise RuntimeError("Directus returned an invalid lt_documents listing")
            documents.extend(page)
            if len(page) < page_size:
                return documents
            offset += page_size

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

    def print_progress(self, completed, total, successes, skipped, failures):
        print(
            f"\r{progress_bar(completed, total)} "
            f"{completed}/{total} checked | {successes} imported | "
            f"{skipped} already present/ignored | {failures} failed",
            end="",
            flush=True,
        )

    def run(self):
        print("Importing all Paperless-ngx documents")
        print(f"Paperless: {self.paperless_url}")
        print(f"Directus: {self.directus_url}")
        print(f"Dry run: {'yes' if self.dry_run else 'no'}")
        print(f"Resume state: {self.state_path}")

        document_list = list(self.list_documents())
        directus_documents = self.list_directus_documents()
        directus_by_paperless_id = {}
        directus_by_signature = {}
        for item in directus_documents:
            paperless_id = item.get("paperless_id")
            if paperless_id is not None:
                directus_by_paperless_id[str(paperless_id)] = item
            existing_type = map_document_type(item.get("doc_type"))
            signature = (
                " ".join(normalize(item.get("title"))),
                existing_type,
                parse_created_date(item.get("document_date")) or "",
            )
            directus_by_signature.setdefault(signature, item)

        total = len(document_list)
        self.state["total"] = total
        self.save_state()
        successes = 0
        skipped = 0
        failures = 0

        for index, summary in enumerate(document_list, start=1):
            document_id = str(summary["id"])
            record = self.state["processed"].get(document_id)
            try:
                document = self.fetch_document_detail(document_id)
                title = str(
                    document.get("title")
                    or summary.get("title")
                    or f"Paperless Document {document_id}"
                ).strip()
                created = parse_created_date(document.get("created") or summary.get("created"))
                content = document.get("content") or ""

                author_name = self.get_paperless_field(
                    document,
                    ["document_author", "Document Author", "author", "correspondent"],
                )
                if isinstance(author_name, dict):
                    author_name = author_name.get("name") or author_name.get("title")
                if author_name is not None:
                    author_name = str(author_name).strip() or None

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
                signature = (
                    " ".join(normalize(title)),
                    doc_type,
                    created or "",
                )
                existing = directus_by_paperless_id.get(document_id)
                if existing is None:
                    existing = directus_by_signature.get(signature)
                if existing:
                    skipped += 1
                    self.state["processed"][document_id] = {
                        "paperless_id": int(document_id),
                        "directus_id": existing["id"],
                        "completed": True,
                        "skipped": True,
                        "reason": "already exists in Directus",
                        "error": None,
                    }
                    self.save_state()
                    self.print_progress(index, total, successes, skipped, failures)
                    continue

                pdf_content = self.download_pdf(document_id)
                checksum = hashlib.sha256(pdf_content).hexdigest()
                filename = self.safe_filename(document, title)
                file_id = self.upload_file(filename, pdf_content, title)

                payload = {
                    "paperless_id": int(document_id),
                    "paperless_checksum": checksum,
                    "title": title,
                    "doc_type": doc_type,
                    "document_date": created,
                    "document_author": author_name,
                    "extracted_text": str(content),
                    "file": file_id,
                    "confidentiality": "internal",
                    "status": "final",
                    "version_no": 1,
                    "is_current": True,
                    "measure": None,
                    "session": None,
                    "committee": None,
                    "barangay_submission": None,
                    "ngo_application": None,
                }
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
                    "completed": True,
                    "skipped": False,
                    "error": None,
                }
                self.state["processed"][document_id] = record
                successes += 1
                self.state["success"] = successes
                self.save_state()
                directus_item = {
                    "id": directus_id,
                    "paperless_id": int(document_id),
                    "title": title,
                    "doc_type": doc_type,
                    "document_date": created,
                }
                directus_by_paperless_id[document_id] = directus_item
                directus_by_signature[signature] = directus_item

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

            self.print_progress(index, total, successes, skipped, failures)

        self.state["success"] = successes
        self.state["failed"] = failures
        self.save_state()
        print()
        print(f"Finished. Imported: {successes}; skipped: {skipped}; failures: {failures}")
        print(f"State saved at: {self.state_path}")


def build_parser():
    parser = argparse.ArgumentParser(
        description="Import Paperless-ngx documents missing from Directus."
    )
    parser.add_argument("--paperless-url")
    parser.add_argument("--paperless-token", default=os.environ.get("PAPERLESS_API_TOKEN"))
    parser.add_argument("--directus-url")
    parser.add_argument("--directus-token", default=os.environ.get("DIRECTUS_TOKEN"))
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
    args.directus_url = args.directus_url or os.environ.get("DIRECTUS_URL", "http://localhost:8058")

    if not args.paperless_token:
        parser.error("PAPERLESS_API_TOKEN or --paperless-token is required")
    if not args.directus_token:
        parser.error("DIRECTUS_TOKEN or --directus-token is required")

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
