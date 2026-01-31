from elasticsearch import Elasticsearch, helpers
from dotenv_vault import load_dotenv
import os

load_dotenv()

client = Elasticsearch(
    "https://my-elasticsearch-project-c5bafb.es.us-central1.gcp.elastic.cloud:443",
    api_key=os.getenv("ELASTIC_CLIENT_API_KEY")
)
