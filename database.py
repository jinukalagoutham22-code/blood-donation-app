import sqlite3
import hashlib
import os

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "blood_donation.db")


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def hash_password(password):
    return hashlib.sha256(password.encode()).hexdigest()


def init_db():
    conn = get_db()
    c = conn.cursor()

    c.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT NOT NULL,
            blood_group TEXT,
            age INTEGER,
            address TEXT,
            lat REAL DEFAULT 17.3850,
            lng REAL DEFAULT 78.4867,
            phone TEXT,
            available INTEGER DEFAULT 1,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS blood_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            doctor_id INTEGER,
            patient_name TEXT,
            blood_group TEXT,
            units INTEGER,
            urgency TEXT,
            hospital_name TEXT,
            hospital_address TEXT,
            hospital_lat REAL,
            hospital_lng REAL,
            status TEXT DEFAULT 'active',
            notify_sms INTEGER DEFAULT 1,
            notify_email INTEGER DEFAULT 1,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (doctor_id) REFERENCES users(id)
        );
        CREATE TABLE IF NOT EXISTS responses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            request_id INTEGER,
            donor_id INTEGER,
            response TEXT,
            responded_at TEXT,
            notified_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (request_id) REFERENCES blood_requests(id),
            FOREIGN KEY (donor_id) REFERENCES users(id)
        );
        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            message TEXT,
            type TEXT DEFAULT 'info',
            read INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS patient_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            doctor_id INTEGER,
            patient_name TEXT,
            blood_group TEXT,
            age INTEGER,
            contact TEXT,
            notes TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
    """)

    c.execute("SELECT COUNT(*) FROM users")
    if c.fetchone()[0] == 0:
        users = [
            ("Dr. Arjun Sharma", "doctor@demo.com", hash_password("doctor123"), "doctor",
             None, None, "Yashoda Hospital Hyderabad", 17.4399, 78.4983, "9100000001", 1),
            ("Ravi Kumar", "ravi@demo.com", hash_password("donor123"), "donor",
             "O+", 28, "Gachibowli Hyderabad", 17.4400, 78.3489, "9100000002", 1),
            ("Priya Singh", "priya@demo.com", hash_password("donor123"), "donor",
             "A+", 24, "Madhapur Hyderabad", 17.4477, 78.3900, "9100000003", 1),
            ("Anil Reddy", "anil@demo.com", hash_password("donor123"), "donor",
             "B+", 31, "Kukatpally Hyderabad", 17.4849, 78.3966, "9100000004", 1),
            ("Sunita Rao", "sunita@demo.com", hash_password("donor123"), "donor",
             "AB+", 26, "Dilsukhnagar Hyderabad", 17.3690, 78.5247, "9100000005", 1),
            ("Kiran Babu", "kiran@demo.com", hash_password("donor123"), "donor",
             "O-", 35, "Secunderabad Hyderabad", 17.4399, 78.4983, "9100000006", 1),
            ("Meera Nair", "meera@demo.com", hash_password("donor123"), "donor",
             "A-", 22, "Banjara Hills Hyderabad", 17.4156, 78.4347, "9100000007", 1),
        ]
        c.executemany(
            "INSERT INTO users (name, email, password, role, blood_group, age, address, lat, lng, phone, available) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            users
        )

        c.execute("SELECT id FROM users WHERE role='doctor' LIMIT 1")
        doctor_id = c.fetchone()[0]

        patient_records = [
            (doctor_id, "Ramesh Verma", "B+", 45, "9876543210", "Post-surgery recovery, needs regular monitoring"),
            (doctor_id, "Lakshmi Devi", "O+", 38, "9876543211", "Anemia patient, scheduled for transfusion"),
            (doctor_id, "Suresh Patil", "A+", 52, "9876543212", "Chronic kidney disease, dialysis ongoing"),
        ]
        c.executemany(
            "INSERT INTO patient_records (doctor_id, patient_name, blood_group, age, contact, notes) VALUES (?, ?, ?, ?, ?, ?)",
            patient_records
        )
        print("Seed data inserted.")

    conn.commit()
    conn.close()
    print("Database initialized successfully.")