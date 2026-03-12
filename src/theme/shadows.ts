export const shadows = [
    'none',
    '0px 2px 1px -1px rgba(0,0,0,0.02),0px 1px 1px 0px rgba(0,0,0,0.01),0px 1px 3px 0px rgba(0,0,0,0.03)',
    '0 4px 12px rgba(0, 0, 0, 0.05)',
    '0 8px 24px rgba(0, 0, 0, 0.08)',
    // Add stub shadows since MUI expects 25 elements in the shadow array
    ...Array(21).fill('none')
];
