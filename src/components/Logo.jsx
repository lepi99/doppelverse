import React, { useEffect, useState } from 'react';
import { Typography } from '@mui/material';
import { LOGO_ICON_BASE } from '../config/tabConfig.js';

// The wobble timer lives here so its updates re-render only the logo, not the whole app.
const Logo = () => {
    const [angle, setAngle] = useState(0);
    const [reducedMotion, setReducedMotion] = useState(false);

    useEffect(() => {
        const mediaQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            ? window.matchMedia('(prefers-reduced-motion: reduce)')
            : null;
        if (!mediaQuery) return undefined;

        const syncPreference = () => {
            const prefersReduced = Boolean(mediaQuery.matches);
            setReducedMotion(prefersReduced);
            if (prefersReduced) setAngle(0);
        };
        syncPreference();

        if (typeof mediaQuery.addEventListener === 'function') {
            mediaQuery.addEventListener('change', syncPreference);
            return () => mediaQuery.removeEventListener('change', syncPreference);
        }
        mediaQuery.addListener?.(syncPreference);
        return () => mediaQuery.removeListener?.(syncPreference);
    }, []);

    useEffect(() => {
        if (reducedMotion) return undefined;
        const interval = setInterval(() => {
            // 1 in 3 chance to rotate by -30..30 degrees, else stay upright
            setAngle(Math.random() < 0.33 ? Math.floor(Math.random() * 61) - 30 : 0);
        }, 2000 + Math.random() * 2000); // 2-4 seconds
        return () => clearInterval(interval);
    }, [reducedMotion]);

    return (
        <Typography component="div" variant="h3" sx={{ fontWeight: 800, color: '#1e293b', display: 'flex', alignItems: 'center', fontSize: { xs: '2rem', sm: '2.5rem' } }}>
            <span
                style={{
                    ...LOGO_ICON_BASE,
                    ...(reducedMotion ? { transition: 'none' } : {}),
                    transform: `scaleX(-1) rotate(${reducedMotion ? 0 : angle}deg)`,
                }}
            >
                D
            </span>
            &nbsp;o<span style={{ color: '#6366f1' }}>ppel</span>&nbsp;Verse
        </Typography>
    );
};

export default Logo;
