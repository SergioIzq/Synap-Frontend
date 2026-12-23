const EUROS = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });

export function formatEuros(amount: number): string {
  return EUROS.format(amount);
}

/** «60,00 € más», «60,00 € menos» o «lo mismo», comparado con `reference`. */
export function compareEuros(amount: number, reference: number): string {
  const difference = Math.round((amount - reference) * 100) / 100;
  return difference === 0 ? 'lo mismo' : `${formatEuros(Math.abs(difference))} ${difference > 0 ? 'más' : 'menos'}`;
}
