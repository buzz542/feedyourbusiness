/** What the audit pages say when something is refused. Plain words, US English, no em dashes. */

export const START_ERRORS: Record<string, string> = {
  closed: "The audit is not open yet. Check back soon.",
  invalid_url:
    "Enter the address of your own website, like yourproduct.com. Links to social profiles and other people's pages do not work.",
  invalid_email: "Enter a valid email address. We send the report there.",
  rate_limited:
    "There have been a lot of audits from this connection or this email today. Please try again tomorrow.",
  unavailable: "We could not start the audit just now. Please try again in a minute.",
};

export const RUN_ERRORS: Record<string, string> = {
  closed: "The audit is not open yet. Check back soon.",
  not_found: "We could not find this audit. It may have been deleted.",
  already_started: "This audit has already been started.",
  brand: "Enter your product or company name, without links or handles.",
  too_few: "Add more questions. The audit needs at least 10.",
  too_many: "Remove some questions. The audit takes at most 15.",
  invalid:
    "Each question needs 12 to 200 characters and no links, email addresses or handles. Check each line.",
  failed:
    "The audit could not get enough answers this time, so there is no report. Your site address, email and questions are deleted after 30 days. Try again with a new audit.",
  unavailable: "Something went wrong. Please try again in a minute.",
};
