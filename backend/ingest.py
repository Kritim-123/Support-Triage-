from typing import Iterable, Tuple, Dict, Any
from elasticsearch import Elasticsearch

INDEX_MAP = {
    "tickets": ("tickets", "ticket_id"),
    "kb_docs": ("kb_docs", "doc_id"),
    "resolutions": ("resolutions", "resolution_id"),
}


def _normalize_item(kind: str, item: Dict[str, Any]) -> Dict[str, Any]:
    item = dict(item)
    if kind == "kb_docs" and item.get("text") and not item.get("content"):
        item["content"] = item["text"]
    return item

def bulk_upsert(client: Elasticsearch, kind: str, items: Iterable[Dict[str, Any]]) -> Tuple[int, list]:
    """
    Upsert items into the appropriate index using bulk API.
    Returns: (success_count, errors)
    """
    if kind not in INDEX_MAP:
        raise ValueError(f"Invalid kind: {kind}")

    index_name, id_field = INDEX_MAP[kind]
    actions = []
    errors = []

    for i, item in enumerate(items):
        item = _normalize_item(kind, item)
        doc_id = item.get(id_field)
        if not doc_id:
            errors.append({"row": i, "error": f"Missing id field '{id_field}'"})
            continue

        actions.append({ "update": {"_index": index_name, "_id": doc_id} })
        actions.append({ "doc": item, "doc_as_upsert": True })

    if not actions:
        return 0, errors

    resp = client.bulk(operations=actions, refresh=True)

    # Elasticsearch bulk response contains item-level errors
    success = 0
    for idx, it in enumerate(resp.get("items", [])):
        op = it.get("update", {})
        if op.get("error"):
            errors.append({"bulk_item": idx, "error": op["error"]})
        else:
            success += 1

    return success, errors
