import secrets
import math
from datetime import datetime
from flask import Flask, request, jsonify, render_template, send_from_directory
from flask_cors import CORS
from database import init_db, get_db, hash_password

app = Flask(__name__, template_folder="templates", static_folder="static")
CORS(app)

sessions = {}

COMPATIBLE = {
    'A+':  ['A+','A-','O+','O-'],
    'A-':  ['A-','O-'],
    'B+':  ['B+','B-','O+','O-'],
    'B-':  ['B-','O-'],
    'AB+': ['A+','A-','B+','B-','AB+','AB-','O+','O-'],
    'AB-': ['A-','B-','AB-','O-'],
    'O+':  ['O+','O-'],
    'O-':  ['O-'],
}


def haversine(lat1, lon1, lat2, lon2):
    R = 6371
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi/2)**2 + math.cos(phi1)*math.cos(phi2)*math.sin(dlambda/2)**2
    return round(2 * R * math.asin(math.sqrt(a)), 1)


def get_user_from_token(req):
    auth = req.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None
    token = auth.split(" ", 1)[1]
    user_id = sessions.get(token)
    if not user_id:
        return None
    db = get_db()
    user = db.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    db.close()
    return user


# ── Static / HTML ────────────────────────────────────────────────────────────

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/static/<path:path>")
def static_files(path):
    return send_from_directory("static", path)


# ── Auth ─────────────────────────────────────────────────────────────────────

@app.route("/api/register", methods=["POST"])
def register():
    data = request.get_json()
    required = ["name", "email", "password", "role"]
    if not all(data.get(f) for f in required):
        return jsonify({"error": "name, email, password and role are required"}), 400
    db = get_db()
    if db.execute("SELECT id FROM users WHERE email=?", (data["email"],)).fetchone():
        db.close()
        return jsonify({"error": "Email already exists"}), 409
    db.execute(
        "INSERT INTO users (name,email,password,role,blood_group,age,address,lat,lng,phone) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (data["name"], data["email"], hash_password(data["password"]), data["role"],
         data.get("blood_group"), data.get("age"), data.get("address"),
         data.get("lat", 17.3850), data.get("lng", 78.4867), data.get("phone")),
    )
    db.commit(); db.close()
    return jsonify({"message": "User registered successfully"}), 201


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json()
    email, password = data.get("email"), data.get("password")
    if not email or not password:
        return jsonify({"error": "email and password are required"}), 400
    db = get_db()
    user = db.execute(
        "SELECT * FROM users WHERE email=? AND password=?",
        (email, hash_password(password))
    ).fetchone()
    db.close()
    if not user:
        return jsonify({"error": "Invalid email or password"}), 401
    token = secrets.token_hex(32)
    sessions[token] = user["id"]
    return jsonify({"token": token, "user": {
        "id": user["id"], "name": user["name"], "email": user["email"],
        "role": user["role"], "blood_group": user["blood_group"],
    }}), 200


@app.route("/api/me", methods=["GET"])
def me():
    user = get_user_from_token(request)
    if not user:
        return jsonify({"error": "Unauthorized"}), 401
    return jsonify({k: user[k] for k in
        ["id","name","email","role","blood_group","age","address","lat","lng","phone","available","created_at"]}), 200


# ── Doctor: Donors ────────────────────────────────────────────────────────────

@app.route("/api/donors", methods=["GET"])
def get_donors():
    user = get_user_from_token(request)
    if not user or user["role"] != "doctor":
        return jsonify({"error": "Forbidden"}), 403
    bg = request.args.get("blood_group")
    db = get_db()
    donors = db.execute("SELECT * FROM users WHERE role='donor'").fetchall()
    db.close()
    result = []
    for d in donors:
        if bg and d["blood_group"] not in COMPATIBLE.get(bg, []):
            continue
        dist = haversine(user["lat"], user["lng"], d["lat"], d["lng"])
        row = {k: d[k] for k in ["id","name","email","role","blood_group","age","address","lat","lng","phone","available","created_at"]}
        row["distance_km"] = dist
        result.append(row)
    result.sort(key=lambda x: x["distance_km"])
    return jsonify(result), 200


# ── Doctor: Blood Request ─────────────────────────────────────────────────────

@app.route("/api/blood-request", methods=["POST"])
def create_blood_request():
    user = get_user_from_token(request)
    if not user or user["role"] != "doctor":
        return jsonify({"error": "Forbidden"}), 403
    data = request.get_json()
    db = get_db()
    cur = db.execute(
        """INSERT INTO blood_requests
           (doctor_id,patient_name,blood_group,units,urgency,hospital_name,hospital_address,hospital_lat,hospital_lng,notify_sms,notify_email)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
        (user["id"], data.get("patient_name"), data.get("blood_group"), data.get("units"),
         data.get("urgency"), data.get("hospital_name"), data.get("hospital_address"),
         data.get("hospital_lat"), data.get("hospital_lng"),
         data.get("notify_sms", 1), data.get("notify_email", 1))
    )
    req_id = cur.lastrowid
    db.commit()

    bg = data.get("blood_group")
    hlat, hlng = data.get("hospital_lat"), data.get("hospital_lng")
    donors = db.execute("SELECT * FROM users WHERE role='donor' AND available=1").fetchall()
    notified = 0
    for d in donors:
        if d["blood_group"] not in COMPATIBLE.get(bg, []):
            continue
        dist = haversine(hlat, hlng, d["lat"], d["lng"])
        if dist > 50:
            continue
        db.execute(
            "INSERT INTO responses (request_id,donor_id,notified_at) VALUES (?,?,?)",
            (req_id, d["id"], datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S"))
        )
        msg = (f"{data.get('urgency','').upper()}: {bg} blood needed at "
               f"{data.get('hospital_name','Hospital')}. "
               f"Patient: {data.get('patient_name','Unknown')}. "
               f"Distance: {dist}km. Please respond.")
        db.execute(
            "INSERT INTO notifications (user_id,message,type) VALUES (?,?,?)",
            (d["id"], msg, "request")
        )
        notified += 1
    db.commit(); db.close()
    return jsonify({"message": f"{notified} donors notified", "notified": notified}), 201


# ── Blood Requests list ───────────────────────────────────────────────────────

@app.route("/api/blood-requests", methods=["GET"])
def blood_requests():
    user = get_user_from_token(request)
    if not user:
        return jsonify({"error": "Unauthorized"}), 401
    db = get_db()
    if user["role"] == "doctor":
        rows = db.execute(
            "SELECT * FROM blood_requests WHERE doctor_id=? ORDER BY created_at DESC",
            (user["id"],)
        ).fetchall()
        result = []
        for r in rows:
            accepted = db.execute(
                "SELECT COUNT(*) FROM responses WHERE request_id=? AND response='accepted'", (r["id"],)
            ).fetchone()[0]
            rejected = db.execute(
                "SELECT COUNT(*) FROM responses WHERE request_id=? AND response='rejected'", (r["id"],)
            ).fetchone()[0]
            total = db.execute(
                "SELECT COUNT(*) FROM responses WHERE request_id=?", (r["id"],)
            ).fetchone()[0]
            row = dict(r)
            row.update({"accepted_count": accepted, "rejected_count": rejected, "total_notified": total})
            result.append(row)
    else:
        rows = db.execute(
            """SELECT br.*, r.response as my_response, u.name as doctor_name
               FROM blood_requests br
               JOIN responses r ON r.request_id=br.id
               JOIN users u ON u.id=br.doctor_id
               WHERE r.donor_id=?
               ORDER BY br.created_at DESC""",
            (user["id"],)
        ).fetchall()
        result = []
        for r in rows:
            row = dict(r)
            row["distance_km"] = haversine(
                r["hospital_lat"] or 17.385, r["hospital_lng"] or 78.4867,
                user["lat"], user["lng"]
            )
            result.append(row)
    db.close()
    return jsonify(result), 200


# ── Stats ─────────────────────────────────────────────────────────────────────

@app.route("/api/stats", methods=["GET"])
def stats():
    user = get_user_from_token(request)
    if not user:
        return jsonify({"error": "Unauthorized"}), 401
    db = get_db()
    if user["role"] == "doctor":
        total = db.execute("SELECT COUNT(*) FROM blood_requests WHERE doctor_id=?", (user["id"],)).fetchone()[0]
        active = db.execute("SELECT COUNT(*) FROM blood_requests WHERE doctor_id=? AND status='active'", (user["id"],)).fetchone()[0]
        accepted = db.execute(
            "SELECT COUNT(*) FROM responses r JOIN blood_requests br ON br.id=r.request_id WHERE br.doctor_id=? AND r.response='accepted'",
            (user["id"],)
        ).fetchone()[0]
        total_donors = db.execute("SELECT COUNT(*) FROM users WHERE role='donor'").fetchone()[0]
        db.close()
        return jsonify({"total_requests": total, "active_requests": active, "accepted": accepted, "total_donors": total_donors}), 200
    else:
        pending = db.execute("SELECT COUNT(*) FROM responses WHERE donor_id=? AND response IS NULL", (user["id"],)).fetchone()[0]
        accepted = db.execute("SELECT COUNT(*) FROM responses WHERE donor_id=? AND response='accepted'", (user["id"],)).fetchone()[0]
        rejected = db.execute("SELECT COUNT(*) FROM responses WHERE donor_id=? AND response='rejected'", (user["id"],)).fetchone()[0]
        db.close()
        return jsonify({"pending": pending, "accepted": accepted, "rejected": rejected}), 200


# ── Patient Records ───────────────────────────────────────────────────────────

@app.route("/api/patient-records", methods=["GET", "POST"])
def patient_records():
    user = get_user_from_token(request)
    if not user or user["role"] != "doctor":
        return jsonify({"error": "Forbidden"}), 403
    db = get_db()
    if request.method == "GET":
        rows = db.execute(
            "SELECT * FROM patient_records WHERE doctor_id=? ORDER BY created_at DESC", (user["id"],)
        ).fetchall()
        db.close()
        return jsonify([dict(r) for r in rows]), 200
    data = request.get_json()
    db.execute(
        "INSERT INTO patient_records (doctor_id,patient_name,blood_group,age,contact,notes) VALUES (?,?,?,?,?,?)",
        (user["id"], data.get("patient_name"), data.get("blood_group"),
         data.get("age"), data.get("contact"), data.get("notes"))
    )
    db.commit(); db.close()
    return jsonify({"message": "Patient record added"}), 201


# ── Donor: Respond ────────────────────────────────────────────────────────────

@app.route("/api/respond", methods=["POST"])
def respond():
    user = get_user_from_token(request)
    if not user or user["role"] != "donor":
        return jsonify({"error": "Forbidden"}), 403
    data = request.get_json()
    req_id = data.get("request_id")
    resp = data.get("response")
    if resp not in ("accepted", "rejected"):
        return jsonify({"error": "response must be accepted or rejected"}), 400
    db = get_db()
    db.execute(
        "UPDATE responses SET response=?, responded_at=? WHERE request_id=? AND donor_id=?",
        (resp, datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S"), req_id, user["id"])
    )
    db.commit()
    br = db.execute("SELECT * FROM blood_requests WHERE id=?", (req_id,)).fetchone()
    if br:
        verb = "ACCEPTED" if resp == "accepted" else "declined"
        msg = (f"Donor {user['name']} ({user['blood_group']}) has {verb} your "
               f"blood request for patient {br['patient_name']}.")
        db.execute(
            "INSERT INTO notifications (user_id,message,type) VALUES (?,?,?)",
            (br["doctor_id"], msg, "response")
        )
        db.commit()
    db.close()
    return jsonify({"message": "Response recorded"}), 200


# ── Notifications ─────────────────────────────────────────────────────────────

@app.route("/api/notifications", methods=["GET"])
def notifications():
    user = get_user_from_token(request)
    if not user:
        return jsonify({"error": "Unauthorized"}), 401
    db = get_db()
    rows = db.execute(
        "SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 20",
        (user["id"],)
    ).fetchall()
    unread = db.execute(
        "SELECT COUNT(*) FROM notifications WHERE user_id=? AND read=0", (user["id"],)
    ).fetchone()[0]
    db.close()
    return jsonify({"notifications": [dict(r) for r in rows], "unread": unread}), 200


@app.route("/api/notifications/read", methods=["POST"])
def mark_read():
    user = get_user_from_token(request)
    if not user:
        return jsonify({"error": "Unauthorized"}), 401
    db = get_db()
    db.execute("UPDATE notifications SET read=1 WHERE user_id=?", (user["id"],))
    db.commit(); db.close()
    return jsonify({"message": "All notifications marked as read"}), 200


# ── Run ───────────────────────────────────────────────────────────────────────

init_db()

if __name__ == "__main__":
    app.run(debug=True, port=5000)