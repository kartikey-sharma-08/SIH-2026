import json
import os
import sqlite3
import tempfile
from datetime import datetime
from typing import Any, Dict, List, Optional

def _resolve_db_file() -> str:
    """Use the OS temp dir on Vercel (serverless filesystem is read-only) or local path elsewhere."""
    if os.environ.get("DATABASE_PATH"):
        return os.environ["DATABASE_PATH"]
    if os.environ.get("VERCEL"):
        return os.path.join(tempfile.gettempdir(), "transformations.db")
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), "transformations.db")


DB_FILE = _resolve_db_file()


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_FILE, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_connection()
    cursor = conn.cursor()

    # 1. Sources Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS sources (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        type TEXT NOT NULL,
        pages INTEGER DEFAULT 1,
        size TEXT,
        raw_text TEXT,
        summary TEXT,
        uploaded TEXT,
        project TEXT DEFAULT 'SIH Content Transformation',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)

    # 2. Transformations / Runs Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        source_id TEXT,
        source_title TEXT NOT NULL,
        date TEXT,
        audience TEXT,
        tone TEXT,
        status TEXT NOT NULL,
        outputs_count INTEGER DEFAULT 0,
        core_summary TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)

    # 3. Artifacts Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS artifacts (
        id TEXT PRIMARY KEY,
        run_id TEXT,
        type TEXT NOT NULL,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        project TEXT DEFAULT 'SIH Content Transformation',
        grounding INTEGER DEFAULT 95,
        consistency INTEGER DEFAULT 95,
        audience_fit INTEGER DEFAULT 93,
        format_fit INTEGER DEFAULT 95,
        updated TEXT,
        body TEXT,
        image_url TEXT,
        summary TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (run_id) REFERENCES runs (id) ON DELETE CASCADE
    )
    """)

    conn.commit()

    # Seed default source if empty
    cursor.execute("SELECT COUNT(*) as count FROM sources")
    if cursor.fetchone()["count"] == 0:
        cursor.execute(
            """
            INSERT INTO sources (id, title, type, pages, size, raw_text, summary, uploaded, project)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "src-q3-incident",
                "Cybersecurity Incident Assessment — Q3",
                "PDF",
                28,
                "4.2 MB",
                "Internal assessment of a Q3 security incident affecting three systems including detection timeline, containment actions, service impact and recommended follow-up controls.",
                "Internal assessment of a Q3 security incident affecting three systems, including detection timeline, containment actions, service impact and recommended follow-up controls.",
                "18 Aug 2026",
                "Q3 Security Communications",
            ),
        )
        conn.commit()

    conn.close()


def save_source(source: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        """
        INSERT INTO sources (id, title, type, pages, size, raw_text, summary, uploaded, project)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            title=excluded.title,
            type=excluded.type,
            pages=excluded.pages,
            size=excluded.size,
            raw_text=excluded.raw_text,
            summary=excluded.summary,
            uploaded=excluded.uploaded,
            project=excluded.project
        """,
        (
            source.get("id"),
            source.get("title", "Untitled Source"),
            source.get("type", "Document"),
            source.get("pages", 1),
            source.get("size", "1.0 MB"),
            source.get("raw_text", ""),
            source.get("summary", ""),
            source.get("uploaded", datetime.now().strftime("%d %b %Y")),
            source.get("project", "SIH Content Transformation"),
        ),
    )
    conn.commit()
    conn.close()
    return source


def get_sources() -> List[Dict[str, Any]]:
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM sources ORDER BY created_at DESC")
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_source_by_id(source_id: str) -> Optional[Dict[str, Any]]:
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM sources WHERE id = ?", (source_id,))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None


def save_run(run: Dict[str, Any], artifacts: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    conn = get_connection()
    cursor = conn.cursor()

    core_sum = run.get("summary") or run.get("core_summary")
    core_sum_str = json.dumps(core_sum) if isinstance(core_sum, dict) else str(core_sum or "")

    artifacts_list = artifacts or run.get("artifacts") or []

    cursor.execute(
        """
        INSERT INTO runs (id, source_id, source_title, date, audience, tone, status, outputs_count, core_summary)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            source_title=excluded.source_title,
            date=excluded.date,
            audience=excluded.audience,
            tone=excluded.tone,
            status=excluded.status,
            outputs_count=excluded.outputs_count,
            core_summary=excluded.core_summary
        """,
        (
            run.get("id"),
            run.get("source_id", ""),
            run.get("sourceTitle") or run.get("source_title", "Custom Source"),
            run.get("date", "Today"),
            run.get("audience", "Executive"),
            run.get("tone", "Executive"),
            run.get("status", "ready"),
            len(artifacts_list),
            core_sum_str,
        ),
    )

    for art in artifacts_list:
        art_sum = art.get("summary") or core_sum
        art_sum_str = json.dumps(art_sum) if isinstance(art_sum, dict) else str(art_sum or "")

        cursor.execute(
            """
            INSERT INTO artifacts (
                id, run_id, type, category, title, project, grounding, consistency,
                audience_fit, format_fit, updated, body, image_url, summary
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                type=excluded.type,
                category=excluded.category,
                title=excluded.title,
                project=excluded.project,
                grounding=excluded.grounding,
                consistency=excluded.consistency,
                audience_fit=excluded.audience_fit,
                format_fit=excluded.format_fit,
                updated=excluded.updated,
                body=excluded.body,
                image_url=excluded.image_url,
                summary=excluded.summary
            """,
            (
                art.get("id"),
                run.get("id"),
                art.get("type", "Deliverable"),
                art.get("category", "Documents"),
                art.get("title", "Generated Output"),
                art.get("project", "SIH Content Transformation"),
                art.get("grounding", 95),
                art.get("consistency", 95),
                art.get("audienceFit") or art.get("audience_fit", 93),
                art.get("formatFit") or art.get("format_fit", 95),
                art.get("updated", "Just now"),
                art.get("body", ""),
                art.get("imageUrl") or art.get("image_url"),
                art_sum_str,
            ),
        )

    conn.commit()
    conn.close()
    return run


def get_runs() -> List[Dict[str, Any]]:
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM runs ORDER BY created_at DESC")
    rows = cursor.fetchall()

    result = []
    for r in rows:
        run_dict = dict(r)
        # Fetch associated artifacts
        cursor.execute("SELECT * FROM artifacts WHERE run_id = ?", (run_dict["id"],))
        art_rows = cursor.fetchall()
        run_dict["artifacts"] = [dict(a) for a in art_rows]

        # Parse core_summary if valid json
        if run_dict.get("core_summary"):
            try:
                run_dict["summary"] = json.loads(run_dict["core_summary"])
            except Exception:
                run_dict["summary"] = run_dict["core_summary"]

        run_dict["sourceTitle"] = run_dict["source_title"]
        run_dict["outputs"] = run_dict["outputs_count"]
        run_dict["outputLabels"] = [a.get("type") for a in run_dict["artifacts"] if a.get("type")]
        result.append(run_dict)

    conn.close()
    return result


def get_run_by_id(run_id: str) -> Optional[Dict[str, Any]]:
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM runs WHERE id = ?", (run_id,))
    row = cursor.fetchone()
    if not row:
        conn.close()
        return None

    run_dict = dict(row)
    cursor.execute("SELECT * FROM artifacts WHERE run_id = ?", (run_id,))
    art_rows = cursor.fetchall()
    run_dict["artifacts"] = [dict(a) for a in art_rows]
    if run_dict.get("core_summary"):
        try:
            run_dict["summary"] = json.loads(run_dict["core_summary"])
        except Exception:
            run_dict["summary"] = run_dict["core_summary"]

    run_dict["sourceTitle"] = run_dict["source_title"]
    run_dict["outputs"] = run_dict["outputs_count"]
    run_dict["outputLabels"] = [a.get("type") for a in run_dict["artifacts"] if a.get("type")]
    conn.close()
    return run_dict


def get_artifacts() -> List[Dict[str, Any]]:
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM artifacts ORDER BY created_at DESC")
    rows = cursor.fetchall()
    conn.close()
    result = []
    for r in rows:
        d = dict(r)
        if d.get("summary"):
            try:
                d["summary"] = json.loads(d["summary"])
            except Exception:
                pass
        d["audienceFit"] = d.get("audience_fit", 93)
        d["formatFit"] = d.get("format_fit", 95)
        d["imageUrl"] = d.get("image_url")
        result.append(d)
    return result


def get_artifact_by_id(artifact_id: str) -> Optional[Dict[str, Any]]:
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM artifacts WHERE id = ?", (artifact_id,))
    row = cursor.fetchone()
    conn.close()
    if not row:
        return None
    d = dict(row)
    if d.get("summary"):
        try:
            d["summary"] = json.loads(d["summary"])
        except Exception:
            pass
    d["audienceFit"] = d.get("audience_fit", 93)
    d["formatFit"] = d.get("format_fit", 95)
    d["imageUrl"] = d.get("image_url")
    return d


# Initialize tables when module is imported
init_db()
