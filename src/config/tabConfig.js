export const LOGO_ICON_BASE = {
    fontSize: '1.25em',
    fontWeight: '900',
    display: 'inline-block',
    color: '#9333EA',
    lineHeight: '0.8',
    marginRight: '-0.2em',
    transform: 'scaleX(-1)',
    transition: 'transform 0.5s cubic-bezier(0.4,2,0.3,1)',
};

export const TAB_THEMES = {
    home: {
        accent: '#7c3aed',
        soft: '#f5f3ff',
        mid: '#ede9fe',
        background: 'linear-gradient(135deg, #faf7ff 0%, #f5f3ff 48%, #fff1f2 100%)',
    },
    explorer: {
        accent: '#2563eb',
        soft: '#eff6ff',
        mid: '#dbeafe',
        background: 'linear-gradient(135deg, #f8fbff 0%, #eff6ff 52%, #ecfeff 100%)',
    },
    single: {
        accent: '#7c3aed',
        soft: '#faf5ff',
        mid: '#f3e8ff',
        background: 'linear-gradient(135deg, #faf7ff 0%, #f5f3ff 52%, #fdf2f8 100%)',
    },
    double: {
        accent: '#db2777',
        soft: '#fdf2f8',
        mid: '#fce7f3',
        background: 'linear-gradient(135deg, #fff7fb 0%, #fdf2f8 52%, #f5f3ff 100%)',
    },
    upload: {
        accent: '#059669',
        soft: '#ecfdf5',
        mid: '#d1fae5',
        background: 'linear-gradient(135deg, #f7fffb 0%, #ecfdf5 52%, #f0fdfa 100%)',
    },
    visualize: {
        accent: '#0891b2',
        soft: '#ecfeff',
        mid: '#cffafe',
        background: 'linear-gradient(135deg, #f7feff 0%, #ecfeff 52%, #eff6ff 100%)',
    },
    moderation: {
        accent: '#dc2626',
        soft: '#fef2f2',
        mid: '#fee2e2',
        background: 'linear-gradient(135deg, #fffafa 0%, #fef2f2 52%, #fff7ed 100%)',
    },
};

// Order here is the order of the tab bar; adminOnly tabs are hidden for other users.
export const TABS = [
    { value: 'home', label: 'Home & Leaderboard', mobileLabel: 'Home', icon: '🏆' },
    { value: 'explorer', label: 'Browse Doppels', mobileLabel: 'Browse', icon: '🔍' },
    { value: 'single', label: 'Create Your Doppel', mobileLabel: 'Create', icon: '✨' },
    { value: 'double', label: 'Suggest a Doppel', mobileLabel: 'Suggest', icon: '💡' },
    { value: 'upload', label: 'Upload', mobileLabel: 'Upload', icon: '📤', adminOnly: true },
    { value: 'visualize', label: 'Visualize DB', mobileLabel: 'Visualize', icon: '📊', adminOnly: true },
    { value: 'moderation', label: 'Moderation', mobileLabel: 'Reports', icon: '🚩', adminOnly: true },
];
