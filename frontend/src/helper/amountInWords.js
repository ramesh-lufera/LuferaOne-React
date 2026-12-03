const small = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function words(value) {
  if (value < 20) return small[value];
  if (value < 100) return `${tens[Math.floor(value / 10)]}${value % 10 ? ` ${small[value % 10]}` : ''}`;
  for (const [size, label] of [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand'], [100, 'Hundred']]) {
    if (value >= size) return `${words(Math.floor(value / size))} ${label}${value % size ? ` ${words(value % size)}` : ''}`;
  }
}
export default function amountInWords(cents) {
  const value = Math.max(0, Math.round(Number(cents) || 0));
  return `${words(Math.floor(value / 100))}${value % 100 ? ` and ${words(value % 100)} Paise` : ''} Only`;
}
