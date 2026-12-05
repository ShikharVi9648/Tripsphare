# Capstone walkthrough

1. Copy `.env.example` to `.env`, replace the local secrets, then run `docker compose up --build`.
2. Open `http://localhost:3000` and search `Bali` for 2 guests with dates `2027-02-10` to `2027-02-12`. Demo inventory is seeded in Ubud, Seminyak, and Panaji.
3. Choose a room. At checkout, select the failed sandbox payment to see the room release, or select successful payment to get a confirmation code.
4. Open `/trips` to see the itinerary; cancel a future confirmed reservation to exercise the sandbox refund.
5. Open `/host` and sign in with the seeded manager account from the README. Add a property, room capacity, and rate, then search its city.
6. Review `/health/live`, `/health/ready`, the API tests, the OpenAPI file, and the assessment evidence directory.

All people, properties, and payments are synthetic. This is a local educational demonstration, not a real booking service. The walkthrough dates are examples; choose future dates when rerunning the capstone later.
