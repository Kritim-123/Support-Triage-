from agent_builder import derive_kibana_url


ELASTIC_MCP_SERVER_PATH = "/api/agent_builder/mcp"


def build_elastic_mcp_url(es_url: str, space_name: str | None = None) -> str:
    kibana_url = derive_kibana_url(es_url).rstrip("/")
    if space_name:
        clean_space = space_name.strip("/")
        return f"{kibana_url}/s/{clean_space}{ELASTIC_MCP_SERVER_PATH}"
    return f"{kibana_url}{ELASTIC_MCP_SERVER_PATH}"


def build_elastic_mcp_client_config(es_url: str, space_name: str | None = None) -> dict:
    mcp_url = build_elastic_mcp_url(es_url, space_name)
    return {
        "mcpServers": {
            "elastic-agent-builder": {
                "command": "npx",
                "args": [
                    "mcp-remote",
                    mcp_url,
                    "--header",
                    "Authorization:${AUTH_HEADER}",
                ],
                "env": {
                    "AUTH_HEADER": "ApiKey ${ELASTIC_API_KEY}",
                },
            }
        }
    }


def build_agent_builder_submission_manifest(es_url: str) -> dict:
    mcp_url = build_elastic_mcp_url(es_url)
    return {
        "project_name": "Support Triage + Auto Resolution Agent",
        "partner_track": "Elastic",
        "agent_platform": "Google Cloud Agent Builder / Gemini",
        "partner_mcp_server": {
            "name": "Elastic Agent Builder MCP server",
            "url": mcp_url,
            "auth": "Authorization: ApiKey ${ELASTIC_API_KEY}",
        },
        "agent_mission": (
            "Triage incoming support tickets, retrieve relevant KB articles and "
            "past resolutions from Elasticsearch, identify duplicates, create a "
            "review gate for low-confidence decisions, route tickets, and assist "
            "employees through resolution."
        ),
        "mcp_tools_expected": [
            "search-kb-docs",
            "search-resolutions",
            "search-tickets",
            "lookup-bugs",
        ],
        "human_control_points": [
            "Admin review for low-confidence triage",
            "Admin assignment or escalation",
            "Employee final outcome marking",
        ],
        "demo_flow": [
            "Connect Elastic credentials during setup",
            "Provision Elastic Agent Builder tools and agents",
            "Import tickets, KB docs, and historical resolutions",
            "Run Gemini/Agent Builder triage with Elastic MCP retrieval",
            "Review, assign, resolve, and track outcomes",
        ],
    }
