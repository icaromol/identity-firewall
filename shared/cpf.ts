const digits = (n: number, length: number) => String(n % 10 ** length).padStart(length, '0');

const cpfDigit = (base: string) =>
  (([...base].reduce((sum, d, i) => sum + Number(d) * (base.length + 1 - i), 0) * 10) % 11) % 10;

// Test CPF with correct check digits, so it passes validation: it may match a
// real person's number (ADR-032). The 000 prefix leaves one repeated sequence,
// all zeros, which validators reject.
export const testCpf = (n: number) => {
  const tail = digits(n, 6);
  const base = `000${tail === '000000' ? '000001' : tail}`;
  const first = cpfDigit(base);
  const second = cpfDigit(`${base}${first}`);
  return `000.${base.slice(3, 6)}.${base.slice(6)}-${first}${second}`;
};
