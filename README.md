# Smart Emergency Blood Donation & Hospital Alert System

## Install
```
pip install -r requirements.txt
```

## Run
```
python app.py
```

## Open
Visit http://localhost:5000 in your browser.

## Demo Credentials

| Role   | Email           | Password  |
|--------|-----------------|-----------|
| Doctor | doctor@demo.com | doctor123 |
| Donor  | ravi@demo.com   | donor123  |
| Donor  | priya@demo.com  | donor123  |
| Donor  | anil@demo.com   | donor123  |
| Donor  | sunita@demo.com | donor123  |
| Donor  | kiran@demo.com  | donor123  |
| Donor  | meera@demo.com  | donor123  |

## Dashboard Sections

**Doctor:**
- Dashboard: stats overview (total requests, active, accepted, total donors)
- Send Request: alert nearby compatible donors with urgency level
- Donors: browse all donors filtered by blood group with distance
- My Requests: view all sent requests with response counts
- Patient Records: manage patient records

**Donor:**
- Dashboard: stats (pending, accepted, declined)
- Blood Requests: view incoming requests, accept or reject
