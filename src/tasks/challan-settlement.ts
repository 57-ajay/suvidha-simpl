import { register } from "./registry";

register({
    id: "challan-settlement",
    name: "Challan Settlement Automation",
    requiredParams: ["vehicleNumber", "portalPhone", "portalOtp"],
    domains: [
        "cabswale-partners.web.app",
        "traffic.delhipolice.gov.in",
        "vcourts.gov.in",
    ],
    buildPrompt: (p) => `
You are automating a challan settlement workflow across 3 websites. Use separate browser tabs for each site. Never close a tab until the entire workflow is done.

VEHICLE: ${p.vehicleNumber}

========================================
PHASE 1: CABSWALE PARTNER PORTAL
========================================
Go to: https://cabswale-partners.web.app/challan/settlement-requests

If you see a login form:
- Enter phone: ${p.portalPhone}
- Submit, wait for OTP field, enter OTP: ${p.portalOtp}
- Submit, wait for dashboard to load

On the Settlement Requests page:
- There is a "Filter By Vehicle No" input at the top. Type: ${p.vehicleNumber}
- Wait for the table to filter
- Find the row showing ${p.vehicleNumber} in the Vehicle No column
- Click the green pencil/edit icon in the "Action" column of that row
- A popup modal opens on the right showing vehicle info, status CHECKSETTLEMENT, and buttons: "Add Challans", "Add Discount"

Leave this popup open. Keep this tab open.

========================================
PHASE 2: DELHI TRAFFIC POLICE
========================================
Open a NEW TAB and go to: https://traffic.delhipolice.gov.in/notice/pay-notice/

The page shows "PENDING NOTICES" with a "Vehicle Number" input and "Search Details" button.

- Type ${p.vehicleNumber} in the "Vehicle Number" field
- Click "Search Details"

If the site asks for a mobile number for OTP:
- Enter mobile: ${p.delhiOtpPhone}
- Submit the mobile number
- if site also needs chasis no. and engine number, you can get that from
    cabswale portal and select 'vehicles' section from left side click on rc button
- Once you have filled all the necessary information proceed appropriaty
- If it needs OTP:
- STOP HERE. Say exactly: "OTP is required, waiting for human intervention"
- Do NOT enter any OTP yourself. Wait for the human.

After OTP is handled, the page shows a list of challans/notices.

Extract EVERY challan from the results:
- Challan ID (full number like DL19016240430095546)
- Offence description
- Fine amount in Rs
- Date

RULES:
- Scroll through ALL results, check for pagination
- Skip any challan with no amount or amount = 0
- If zero results found, skip the rest of Phase 2

If challans were found, switch to the Cabswale portal tab:
- The action popup should still be open for ${p.vehicleNumber}
- If not, filter by vehicle number and click the edit icon again
- Click "Add Challans" button in the popup
- A dialog appears with title "Extract Challans" and a "Challan Data" textarea
- The dialog says: "Paste the raw challan data below - it can be unstructured text, a table copy, or any format. We'll extract the details automatically."
- Paste ALL the challan data you extracted (IDs, offences, amounts, dates) into the textarea
- Click the blue "Extract Challans" button
- Wait for extraction to complete
- once extraction is done a 'blue button' with text 'Add challan' appears, click it to save them.
- Verify challan cards now appear in the popup, each showing ID, amount, offence, date, and a "Settlement Amount (Rs)" input

Do NOT enter settlement amounts yet.

========================================
PHASE 3: VIRTUAL COURTS (DISCOUNTS)
========================================
Open a NEW TAB and go to: https://vcourts.gov.in/virtualcourt/index.php

At the bottom of the page there is a "Select Department" dropdown and "Proceed Now" button.

- Click the "Select Department" dropdown
- Select the appropriate department for ${p.vehicleNumber}:
  ${p.vehicleNumber.startsWith("HR") ? '- Select "Haryana(Traffic Department)"' : ""}
  ${p.vehicleNumber.startsWith("DL") ? '- Select "Delhi(Notice Department)" or "Delhi(Traffic Department)"' : ""}
  ${p.vehicleNumber.startsWith("UP") ? '- Select "Uttar Pradesh(Traffic Department)"' : ""}
  ${!["HR", "DL", "UP"].some((x) => p.vehicleNumber.startsWith(x)) ? "- Find the department matching the vehicle's state code" : ""}
- Click "Proceed Now"

On the next page there are 4 tabs: Mobile Number, CNR Number, Party Name, Challan/Vehicle No.
- Click "Challan/Vehicle No." tab
- Enter vehicle number: ${p.vehicleNumber}
- There is a CAPTCHA image. Read the distorted text and type it in "Enter Captcha" field
- Click "Submit"

If CAPTCHA is wrong:
- Click the refresh icon next to the CAPTCHA to get a new image
- Try again (up to 2 attempts)
- If still failing, say: "CAPTCHA needs human help" and wait

After successful search, the results show challans with settlement/discount amounts.
Extract ALL challans with:
- Challan ID
- Discounted/settlement amount (the payable amount)

Skip any with 0 or no amount.

If challans with discounts were found, switch to the Cabswale portal tab:
- The action popup should still be open if not reopen it for same vehicle ${p.vehicleNumber}
- Click "Add Discount" button in the popup
- Paste the discount data (challan IDs with their discount amounts)
- Click Extract button to extract discounted data.
- wait for it to be finish.

- Match by challan ID. The popup shows "Challan #<ID>" format.
- If a challan has no matching discount, leave its settlement amount empty

After extraction is done:
- Click on save button (blue button at bottom of popup)
- Wait for save confirmation

========================================
COMPLETION
========================================
Report what you accomplished:
- How many challans were found on Delhi Traffic
- How many were added to the portal
- How many had discount amounts from Virtual Courts
- Whether the draft was saved successfully
  `.trim(),
});
