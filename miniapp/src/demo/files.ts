// Files of other apps for splitting expenses, to try Settings → Import on
// here: a group as Splitwise writes one and a group as Spliit does. In
// both are people of the demo, and someone who is new to it.

/** A trip: who paid is not in such a file, only what each one is up or down by. */
const SPLITWISE = [
  "Date,Description,Category,Cost,Currency,Alex,Mila,Boris,Nora",
  "",
  "2026-11-02,Flights to Lisbon,Plane,480.00,EUR,360.00,-120.00,-120.00,-120.00",
  "2026-11-03,Apartment,Hotel,600.00,EUR,-150.00,450.00,-150.00,-150.00",
  "2026-11-03,Groceries,Groceries,64.40,EUR,-16.10,-16.10,48.30,-16.10",
  "2026-11-04,Dinner at Ramiro,Dining out,128.00,EUR,-32.00,-32.00,-32.00,96.00",
  "2026-11-05,Taxi to the airport,Taxi,24.00,EUR,18.00,-6.00,-6.00,-6.00",
  "2026-11-08,Mila paid Alex,Payment,100.00,EUR,-100.00,100.00,0.00,0.00",
  "",
  "Total balance, , ,EUR,79.90,375.90,-259.70,-196.10",
  "",
].join("\n");

const everyone = (shares: number) => ["a", "d", "k"].map((participantId) => ({ participantId, shares }));

/** A flat: amounts in cents, and a way of sharing with each expense. */
const SPLIIT = JSON.stringify({
  id: "demo-flat", name: "Flat", currency: "€", currencyCode: "EUR",
  participants: [{ id: "a", name: "Alex" }, { id: "d", name: "Dan" }, { id: "k", name: "Kira" }],
  expenses: [
    { id: "e1", expenseDate: "2026-10-01", title: "Rent, October", category: { grouping: "Home", name: "Rent" }, amount: 150000, paidById: "a",
      paidFor: everyone(100), isReimbursement: false, splitMode: "EVENLY", notes: "" },
    { id: "e2", expenseDate: "2026-10-04", title: "Internet", category: { grouping: "Utilities", name: "TV/Phone/Internet" }, amount: 3600, paidById: "k",
      paidFor: everyone(100), isReimbursement: false, splitMode: "EVENLY", notes: "" },
    { id: "e3", expenseDate: "2026-10-09", title: "Electricity", category: { grouping: "Utilities", name: "Electricity" }, amount: 8400, paidById: "d",
      paidFor: [{ participantId: "a", shares: 200 }, { participantId: "d", shares: 100 }, { participantId: "k", shares: 100 }],
      isReimbursement: false, splitMode: "BY_SHARES", notes: "Alex works from home" },
    { id: "e4", expenseDate: "2026-10-12", title: "Rent", category: null, amount: 50000, paidById: "d",
      paidFor: [{ participantId: "a", shares: 100 }], isReimbursement: true, splitMode: "EVENLY", notes: "" },
  ],
});

export const SAMPLE_FILES: readonly { name: string; text: string }[] = [
  { name: "Splitwise", text: SPLITWISE },
  { name: "Spliit", text: SPLIIT },
];
