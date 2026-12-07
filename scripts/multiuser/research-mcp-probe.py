"""Disposable integration test client; official SDK, no mock connector responses."""
import asyncio
import json
import os
import sys
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main():
    parameters = StdioServerParameters(command=sys.executable, args=["-m", "bnr.mcp_server", "--config", os.environ["BM_TEST_CONNECTOR_CONFIG"]], env=dict(os.environ))
    async with stdio_client(parameters) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            names = {t.name for t in (await session.list_tools()).tools}
            assert {"bibliomap_connections", "bibliomap_read", "bibliomap_submit", "bibliomap_job"} <= names
            async def call(name, args):
                result = await session.call_tool(name, args)
                return result.structuredContent or json.loads(result.content[0].text)
            connections = await call("bibliomap_connections", {})
            assert connections["connections"][0]["id"] == "disposable"
            page = await call("bibliomap_read", {"connection_id": "disposable", "operation": "evidence_page", "request": {"evidence_id": os.environ["BM_TEST_EVIDENCE"], "limit": 2}})
            assert page["total"] == 4 and page["records"][0]["display_name"] == "μ original"
            rejected = await call("bibliomap_read", {"connection_id": "disposable", "operation": "evidence_page", "request": {"url": "http://attacker.invalid"}})
            assert rejected["code"] == "invalid_spec"
            common = await call("engine_catalog", {})
            protected = await call("bibliomap_read", {"connection_id":"disposable","operation":"engine_catalog"})
            assert "operation_contracts" in common, common
            assert "engine" in protected, protected
            assert common["operation_contracts"]==protected["engine"]["operation_contracts"]
            assert common["bibliometric_families"]==protected["engine"]["bibliometric_families"]
            original_sources=[];offset=0
            while True:
                source_page=await call("bibliomap_read",{"connection_id":"disposable","operation":"engine_sources","request":{"offset":offset,"limit":100}})
                original_sources.extend(source_page["sources"])
                if source_page["next_offset"]is None:break
                offset=source_page["next_offset"]
            common_sources=[];offset=0
            while True:
                source_page=await call("engine_sources",{"offset":offset,"limit":100})
                common_sources.extend(source_page["sources"])
                if source_page["next_offset"]is None:break
                offset=source_page["next_offset"]
            assert original_sources==common_sources
            assert len(common_sources)==common["runtime"]["source_manifest_read"]["total"]==protected["engine"]["runtime"]["source_manifest_read"]["total"]
            from bnr.contracts import load_json
            from bnr.resources import resource_root
            plan={"schema_version":"bnr.engine-plan.v1","steps":[{"id":"sdk-map","stage":"construct_network","parameters":{"method":"bibliographic_coupling","counting":"full","normalization":"raw","min_support":1,"min_occurrence":1,"min_weight":0},"dependencies":{"build_corpus":"corpus","audit_corpus":"audit"},"related_jobs":[],"job_bindings":{},"artifact_bindings":{}}]}
            submitted=await call("bibliomap_engine",{"connection_id":"disposable","operation":"submit","request":{"evidenceId":os.environ["BM_TEST_EVIDENCE"],"expectedEvidenceChecksum":page["parent"]["evidence_checksum"],"idempotencyKey":"sdk-unified-proof","protocol":load_json(resource_root()/"examples/protocol.json"),"plan":plan}})
            assert "id"in submitted,submitted
            for _ in range(300):
                executed=await call("bibliomap_job",{"connection_id":"disposable","job_id":submitted["id"]})
                if executed["status"]in {"succeeded","failed","cancelled"}:break
                await asyncio.sleep(.05)
            assert executed["status"]=="succeeded",executed
            offset=0;graph_file=None
            while graph_file is None:
                manifest=await call("bibliomap_engine",{"connection_id":"disposable","operation":"page","request":{"result_id":executed["resultId"],"offset":offset,"limit":100}})
                graph_file=next((row for row in manifest["files"]if row["path"].endswith("/graph.json")),None)
                offset=manifest["next_offset"]
                assert graph_file is not None or offset is not None
            chunk=await call("bibliomap_engine",{"connection_id":"disposable","operation":"bytes","request":{"result_id":executed["resultId"],"index":graph_file["index"],"max_bytes":32000}})
            import base64
            graph=json.loads(base64.b64decode(chunk["data_base64"]))
            assert len(graph["nodes"])==4 and len(graph["edges"])==1
            status = await call("bibliomap_job", {"connection_id": "disposable", "job_id": os.environ["BM_TEST_JOB"]})
            assert status["status"] == "succeeded"
            summary = await call("bibliomap_read", {"connection_id": "disposable", "operation": "result_page", "request": {"result_id": status["resultId"]}})
            assert summary["nodes"] == 4 and summary["edges"] == 1
            artifacts = await call("bibliomap_read", {"connection_id": "disposable", "operation": "result_page", "request": {"result_id": status["resultId"], "section": "artifacts"}})
            artifact = await call("bibliomap_read", {"connection_id": "disposable", "operation": "artifact_text", "request": {"result_id": status["resultId"], "artifact_index": 0, "max_bytes": 1000}})
            assert artifact["text"] and artifact["sha256"] == artifacts["values"][0]["sha256"]
            saved = await call("bibliomap_finding", {"connection_id": "disposable", "result_id": status["resultId"], "name": "Test interpretation", "text": "Descriptive fixture only."})
            findings = await call("bibliomap_read", {"connection_id": "disposable", "operation": "findings", "request": {"limit": 1}})
            assert saved["id"] == findings["findings"][0]["id"] and findings["findings"][0]["text"] == "Descriptive fixture only."
            print(json.dumps({"official_sdk": True, "tools_discovered": len(names), "checks": 8, "finding_id": saved["id"]}))


if __name__ == "__main__": asyncio.run(main())
