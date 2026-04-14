export function normalizeLabel(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function getAutomationSteps() {
  return [
    { label: 'Outlook Calendar', optional: true, delayMs: 1800 },
    { label: 'Today', optional: false, delayMs: 2200 },
    { label: 'Tomorrow', optional: false, delayMs: 2200 },
    { label: 'Today', optional: false, delayMs: 1500 }
  ];
}

export function summarizeAutomationResults(results) {
  return results.map((result) => {
    const prefix = result.found ? 'clicked' : (result.optional ? 'skipped' : 'missing');
    return `${prefix} ${result.label}`;
  }).join(', ');
}
