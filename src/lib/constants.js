export const TABLES = [
  'clients', 'hair_profiles', 'patch_tests', 'categories', 'services',
  'service_price_history', 'appointments', 'appointment_services',
  'service_records', 'color_formulas', 'formula_items', 'photos',
  'products', 'stock_movements', 'payments', 'invoices', 'expenses',
  'expense_categories', 'settings',
];

export const PAYMENT_METHODS = ['Cash', 'Card', 'Zelle', 'Venmo', 'Cash App', 'Other'];
export const APPOINTMENT_STATUSES = ['Booked', 'Confirmed', 'Completed', 'Cancelled', 'No-Show'];
export const PRODUCT_TYPES = [
  'Hair Color Tube', 'Toner', 'Lightener/Bleach', 'Developer', 'Treatment',
  'Shampoo/Conditioner', 'Facial Product', 'Threading Supplies', 'Makeup',
  'Tools', 'Disposables',
];
export const CHEMICAL_TYPES = [
  'Root Touch-Up', 'Grey Coverage', 'Highlights', 'Balayage', 'Global Color',
  'Toner/Gloss', 'Lightening', 'Dual/Combined services',
];
export const CATEGORY_KINDS = [
  { value: 'chemical', label: 'Hair chemical work' },
  { value: 'cut', label: 'Hair cuts' },
  { value: 'treatment', label: 'Hair treatments' },
  { value: 'threading', label: 'Threading' },
  { value: 'facial', label: 'Facials' },
  { value: 'makeup', label: 'Makeup' },
  { value: 'other', label: 'Other' },
];
export const REFERRALS = ['Referral', 'Instagram', 'Facebook', 'TikTok', 'Google', 'Walk-in', 'Friend or family', 'Other'];
export const SKIN_TYPES = ['Normal', 'Dry', 'Oily', 'Combination', 'Sensitive'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const DEFAULT_SETTINGS = {
  id: 'settings',
  businessName: 'Sané Beauty',
  ownerName: '',
  email: '',
  phone: '',
  address: '',
  website: '',
  taxId: '',
  receiptFooter: 'Thank you for choosing Sané Beauty. We look forward to seeing you again.',
  currency: 'USD',
  logo: '',
  taxRate: 0,
  taxLabel: 'Sales tax',
  invoiceDueDays: 7,
  invoiceAutoCreate: false,
  invoiceNotes: '',
  dateFormat: 'MMM D, YYYY',
  timeFormat: '12',
  remindersEnabled: true,
  reminderMinutes: 30,
  autoLockMinutes: 5,
  workingHours: Object.fromEntries(
    DAYS.map((_, i) => [i, { open: i !== 0, start: '09:00', end: i === 6 ? '16:00' : '18:00' }]),
  ),
};

export const DEFAULT_MENU = [
  {
    id: 'cat-chemical', name: 'Hair Chemical Work', kind: 'chemical',
    services: [
      ['Root Touch-Up', 75, 90], ['Grey Coverage', 85, 100],
      ['Highlights (partial/full)', 140, 150, true], ['Balayage', 180, 180, true],
      ['Global Color', 110, 120], ['Toner/Gloss', 45, 45],
      ['Dual/Combined Services', 200, 210, true],
    ],
  },
  {
    id: 'cat-treatment', name: 'Hair Treatments', kind: 'treatment',
    services: [
      ['Deep Conditioning', 35, 30], ['Keratin Treatment', 220, 150, true],
      ['Hair Spa', 60, 60], ['Protein Treatment', 70, 60], ['Scalp Treatment', 45, 40],
    ],
  },
  {
    id: 'cat-threading', name: 'Threading', kind: 'threading',
    services: [
      ['Eyebrows', 12, 15], ['Upper Lip', 8, 10], ['Chin', 8, 10],
      ['Forehead', 10, 10], ['Sides', 10, 10], ['Full Face', 35, 30],
    ],
  },
  {
    id: 'cat-facial', name: 'Facials', kind: 'facial',
    services: [
      ['Basic/Clean-up Facial', 45, 45], ['Deep Cleansing', 65, 60],
      ['Hydrating', 70, 60], ['Anti-Aging', 90, 75], ['Brightening', 75, 60],
    ],
  },
  {
    id: 'cat-cut', name: 'Hair Cutting', kind: 'cut',
    services: [
      ['Straight Cut', 40, 40], ['Layers Cut', 50, 50], ['Long Layers', 55, 55],
      ['Bob', 55, 50], ['Bangs/Fringe', 15, 15], ['Trim', 25, 25],
      ['Kids Cut', 25, 30], ['Blow-dry/Styling', 40, 40],
    ],
  },
  {
    id: 'cat-makeup', name: 'Makeup', kind: 'makeup',
    services: [
      ['Party Makeup', 70, 60], ['Bridal Makeup', 180, 120, true],
      ['Engagement Makeup', 130, 90], ['Eye Makeup Only', 35, 30],
      ['Lashes Application', 20, 20],
    ],
  },
];

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Products/Stock', 'Tools & Equipment', 'Utilities', 'Rent/Home Use',
  'Marketing', 'Training/Courses', 'Supplies/Disposables',
  'Licenses & Insurance', 'Miscellaneous',
];

export const emptyData = () => ({
  clients: [], hair_profiles: [], patch_tests: [], categories: [], services: [],
  service_price_history: [], appointments: [], appointment_services: [],
  service_records: [], color_formulas: [], formula_items: [], photos: [],
  products: [], stock_movements: [], payments: [], invoices: [], expenses: [],
  expense_categories: [], settings: [],
});
