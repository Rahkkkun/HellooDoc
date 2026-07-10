// Stripe Subscription Plans Configuration
// These are TEST MODE products - no real payments will be processed

export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  price: number;
  consultations: number;
  billing: string;
  priceId: string;
  productId: string;
  features: string[];
}

// Stripe product and price IDs (Test Mode)
export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'basic',
    name: 'Basic Plan',
    description: '5 video consultations per month',
    price: 499,
    consultations: 5,
    billing: 'Billed monthly',
    priceId: 'price_1Sp85zHId0drhFCI0Fpph2mN',
    productId: 'prod_TmAC9A9wQKBp95',
    features: [
      '5 video consultations',
      'Basic support',
      'Access to all doctors',
    ],
  },
  {
    id: 'standard',
    name: 'Standard Plan',
    description: '15 video consultations per month',
    price: 1299,
    consultations: 15,
    billing: 'Billed monthly',
    priceId: 'price_1Sp8JrHId0drhFCIAdnsysD0',
    productId: 'prod_TmAEu7R2dnzuLJ',
    features: [
      '15 video consultations',
      'Priority support',
      'Access to all doctors',
      'Appointment reminders',
    ],
  },
  {
    id: 'premium',
    name: 'Premium Plan',
    description: 'Unlimited video consultations',
    price: 2499,
    consultations: -1, // -1 means unlimited
    billing: 'Billed monthly',
    priceId: 'price_1Sp8JHHId0drhFCIJiKMa7Lz',
    productId: 'prod_TmAEMdTIykeEpk',
    features: [
      'Unlimited consultations',
      '24/7 priority support',
      'Access to all doctors',
      'Appointment reminders',
      'Family members included',
    ],
  },
];

export const getPlanByProductId = (productId: string): SubscriptionPlan | undefined => {
  return SUBSCRIPTION_PLANS.find(plan => plan.productId === productId);
};

export const getPlanById = (id: string): SubscriptionPlan | undefined => {
  return SUBSCRIPTION_PLANS.find(plan => plan.id === id);
};
