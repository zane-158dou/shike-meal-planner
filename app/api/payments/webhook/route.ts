import { paymentsDisabled } from '../../../../lib/payments.ts';

export async function POST() { return paymentsDisabled(); }
