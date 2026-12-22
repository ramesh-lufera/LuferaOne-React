export const sheetColumnTypes = [
  ['text', 'Text'], ['number', 'Number'], ['email', 'Email'], ['phone', 'Phone'],
  ['dropdown', 'Dropdown'], ['checkbox', 'Checkbox'], ['file', 'File upload'],
  ['date', 'Date'], ['datetime', 'Date time'],
];

export function cellValidationError(value, settings = {}) {
  if (value === '' || value == null) return '';
  switch (settings.type) {
    case 'number': return Number.isFinite(Number(value)) ? '' : 'Enter a valid number.';
    case 'email': return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? '' : 'Enter a valid email address.';
    case 'phone': return /^[+\d\s().-]{3,30}$/.test(value) && value.replace(/\D/g, '').length >= 3 ? '' : 'Enter a valid phone number.';
    case 'dropdown': return settings.options?.includes(value) ? '' : 'Choose one of the dropdown options.';
    case 'checkbox': return ['true', 'false'].includes(value) ? '' : 'Choose checked or unchecked.';
    case 'date': {
      const date = new Date(`${value}T00:00:00Z`);
      return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? '' : 'Choose a valid date.';
    }
    case 'datetime': return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value) && Number.isFinite(new Date(value).getTime()) && !cellValidationError(value.slice(0, 10), { type: 'date' }) ? '' : 'Choose a valid date and time.';
    default: return '';
  }
}
