from flask import Flask, render_template, jsonify, send_from_directory
import json
import os

app = Flask(__name__)

DATA_PATH = os.path.join(app.static_folder, "data", "analyses.json")
EDGE_PATH = os.path.join(app.static_folder, "data", "edge.json")
CPP_PATH = os.path.join(app.static_folder, "data", "cpp_assessment.json")
CHARTS_DIR = os.path.join(app.static_folder, "charts")


def load_data():
    with open(DATA_PATH, "r") as f:
        return json.load(f)


def load_edge():
    with open(EDGE_PATH, "r") as f:
        return json.load(f)


def load_cpp_assessment():
    with open(CPP_PATH, "r") as f:
        return json.load(f)


# ── Pages ──────────────────────────────────────────────────────────
@app.route("/")
def index():
    return render_template("index.html")


# ── API ────────────────────────────────────────────────────────────
@app.route("/api/data")
def api_data():
    """Full dataset: overview stats + all analyses."""
    return jsonify(load_data())


@app.route("/api/overview")
def api_overview():
    """Top-level stats only."""
    data = load_data()
    return jsonify({
        "overview": data["overview"],
        "hero": data["hero"],
        "stats_bar": data["stats_bar"],
    })


@app.route("/api/analyses")
def api_analyses():
    """List of analyses (metadata only, no heavy descriptions)."""
    data = load_data()
    return jsonify([
        {
            "id": a["id"],
            "title": a["title"],
            "nav_subtitle": a["nav_subtitle"],
            "chart": a["chart"],
        }
        for a in data["analyses"]
    ])


@app.route("/api/analysis/<int:analysis_id>")
def api_analysis(analysis_id):
    """Single analysis with full detail."""
    data = load_data()
    for a in data["analyses"]:
        if a["id"] == analysis_id:
            return jsonify(a)
    return jsonify({"error": "Analysis not found"}), 404


@app.route("/api/edge")
def api_edge():
    """Walk-forward ML ensemble artifact built from public Polymarket data."""
    if not os.path.exists(EDGE_PATH):
        return jsonify({
            "error": "Edge artifact not built",
            "hint": "Run: python scripts/build_edge.py --refresh",
        }), 404
    return jsonify(load_edge())


@app.route("/api/cpp-assessment")
def api_cpp_assessment():
    """C++ PAVA isotonic calibration audit on out-of-sample predictions."""
    if not os.path.exists(CPP_PATH):
        return jsonify({
            "error": "C++ assessment not built",
            "hint": "Run: python scripts/run_cpp_assessment.py",
        }), 404
    return jsonify(load_cpp_assessment())


@app.route("/charts/<path:filename>")
def serve_chart(filename):
    """Serve chart images."""
    return send_from_directory(CHARTS_DIR, filename)


@app.route("/api/chart-data/<path:filename>")
def serve_chart_data(filename):
    """Serve chart JSON data for Plotly rendering."""
    chart_json_dir = os.path.join(app.static_folder, "data", "charts")
    return send_from_directory(chart_json_dir, filename)


# ── Run ────────────────────────────────────────────────────────────
if __name__ == "__main__":
    app.run(debug=True, port=5050)
