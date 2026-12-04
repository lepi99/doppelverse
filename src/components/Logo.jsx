import React, { useEffect, useState } from 'react';
import { Typography } from '@mui/material';
import { LOGO_ICON_BASE } from '../config/tabConfig.js';

// The wobble timer lives here so its updates re-render only the logo, not the whole app.
const Logo = () => {
    const [angle, setAngle] = useState(0);

    useEffect(() => {
        const interval = setInterval(() => {
            // 1 in 3 chance to rotate by -30..30 degrees, else stay upright
            setAngle(Math.random() < 0.33 ? Math.floor(Math.random() * 61) - 30 : 0);
        }, 2000 + Math.random() * 2000); // 2-4 seconds
        return () => clearInterval(interval);
    }, []);

    return (
        <Typography component="h1" variant="h3" sx={{ fontWeight: 800, color: '#1e293b', display: 'flex', alignItems: 'center', fontSize: { xs: '2rem', sm: '2.5rem' } }}>
            <span style={{ ...LOGO_ICON_BASE, transform: `scaleX(-1) rotate(${angle}deg)` }}>D</span>&nbsp;o<span style={{ color: '#6366f1' }}>ppel</span>&nbsp;Verse
        </Typography>
    );
};

export default Logo;
