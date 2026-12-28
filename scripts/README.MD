## Paperless-ngx document import

Run the Directus schema migration first to add the `paperless_id` and `paperless_checksum` tracking fields, then install the importer dependency and run a dry run before importing:

```bash
DIRECTUS_URL=http://localhost:8058 DIRECTUS_TOKEN=... node directus/schema.mjs
python -m pip install -r scripts/requirements-import.txt
python scripts/import_paperless_documents.py --dry-run
python scripts/import_paperless_documents.py
```

The importer checks all Paperless-ngx documents without using a tag filter, and imports documents that are not already represented in Directus. It does not update existing records or delete any Directus records, including documents uploaded outside Paperless-ngx.
