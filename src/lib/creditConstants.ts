// Credit System Constants
export const CREDIT_VALUE = 10; // $10 per credit total
export const PLATFORM_FEE_PER_CREDIT = 2; // $2 platform fee per credit
export const DOCTOR_EARNINGS_PER_CREDIT = 8; // $8 to doctor per credit
export const APPOINTMENT_COST_CREDITS = 2; // Each appointment costs 2 credits

// Helper functions
export const calculateTotalAmount = (credits: number) => credits * CREDIT_VALUE;
export const calculatePlatformFee = (credits: number) => credits * PLATFORM_FEE_PER_CREDIT;
export const calculateNetPayout = (credits: number) => credits * DOCTOR_EARNINGS_PER_CREDIT;
