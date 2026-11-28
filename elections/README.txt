MITHAQ ELECTORAL — SAME-PAGE RESULTS FIX

IMPORTANT CHANGE
The full results view now opens INSIDE the existing delegate dashboard. It does not navigate to results.html and does not initialise another authentication flow. This avoids the cross-page session issue entirely.

UPLOAD
Replace the complete `elections` folder in the repository with this folder.
Keep `mithaqlogo.png` in the repository root.

USE
1. Sign in once at /elections/.
2. Under a closed ballot, click "View full results and pie chart".
3. Results expand below the ballots in the same page, using the already-authenticated Firebase user.

The results page includes a doughnut-style pie chart, legend, vote counts, percentages, total recorded votes and ballot metadata. Open ballot figures are labelled provisional.

SECURITY
Existing public Firestore rules still make the voting prototype insecure. Do not use for official OIM elections until rules/backend enforce eligibility, one vote per state, ballot deadlines, and vote integrity.
