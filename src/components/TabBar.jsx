import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Box, ListItemIcon, ListItemText, Menu, MenuItem, Tab, Tabs, useEventCallback, useMediaQuery, useTheme } from '@mui/material';
import { TABS } from '../config/tabConfig.js';
import { isPlainLeftClick, tabPath } from '../utils/routes.js';

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Responsive tab bar: tabs that do not fit collapse into a "More" menu. Tabs are real
 * links (new tab, copy link, crawlers); plain clicks stay in the app.
 */
const TabBar = ({ activeTab, activeTheme, isAdmin, onSelect }) => {
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
    const [anchorEl, setAnchorEl] = useState(null);
    const [visibleTabs, setVisibleTabs] = useState(4);
    const tabsRef = useRef(null);

    const tabs = useMemo(() => TABS.filter(tab => !tab.adminOnly || isAdmin), [isAdmin]);

    const updateVisibleTabs = useEventCallback(() => {
        if (isMobile || !tabsRef.current) {
            setVisibleTabs(tabs.length);
            return;
        }

        const tabsContainer = tabsRef.current;
        const containerWidth = tabsContainer.clientWidth;
        const tabElements = Array.from(tabsContainer.querySelectorAll('.MuiTab-root'));
        const moreButtonWidth = tabElements[tabElements.length - 1]?.clientWidth || 100;

        let totalWidth = moreButtonWidth;
        let newVisibleTabs = 0;

        for (let i = 0; i < tabs.length; i++) {
            const tabWidth = tabElements[i]?.clientWidth || 200; // Fallback width
            if (totalWidth + tabWidth > containerWidth) {
                break;
            }
            totalWidth += tabWidth;
            newVisibleTabs++;
        }
        setVisibleTabs(Math.max(1, newVisibleTabs));
    });

    useEffect(() => {
        window.addEventListener('resize', updateVisibleTabs);
        return () => window.removeEventListener('resize', updateVisibleTabs);
    }, [updateVisibleTabs]);

    // Run the calculation after the initial render and when mobile state changes
    useBrowserLayoutEffect(() => {
        updateVisibleTabs();
    }, [isMobile, updateVisibleTabs]);

    const handleMenuClick = (event) => setAnchorEl(event.currentTarget);
    const handleMenuClose = () => setAnchorEl(null);
    const keepPlainClickInApp = (event) => {
        if (isPlainLeftClick(event)) event.preventDefault();
    };

    const showMoreButton = !isMobile && visibleTabs < tabs.length;
    const isTabInMenu = (value) => showMoreButton && tabs.findIndex(t => t.value === value) >= visibleTabs;

    return (
        <Box>
            <Tabs
                ref={tabsRef}
                value={isTabInMenu(activeTab) ? 'more' : activeTab}
                onChange={(event, v) => { if (v !== 'more' && isPlainLeftClick(event)) onSelect(v); }}
                variant={isMobile ? "fullWidth" : "scrollable"}
                scrollButtons="auto"
                textColor="primary"
                indicatorColor="primary"
                aria-label="Doppelverse Tabs"
                sx={{
                    mb: 4,
                    borderRadius: 2.5,
                    bgcolor: 'grey.50',
                    border: '1px solid',
                    borderColor: 'divider',
                    p: 0.5,
                    '& .MuiTab-root': {
                        borderRadius: 2,
                        mx: 0.25,
                        minHeight: 52,
                        textTransform: 'none',
                        fontWeight: 700,
                        color: 'text.secondary',
                        transition: 'background-color 180ms ease, color 180ms ease',
                    },
                    '& .Mui-selected': {
                        color: activeTheme.accent,
                        bgcolor: activeTheme.soft,
                    },
                    '& .MuiTabs-indicator': {
                        height: 3,
                        borderRadius: 3,
                        backgroundColor: activeTheme.accent,
                    },
                }}
            >
                {tabs.slice(0, visibleTabs).map(tab => (
                    <Tab
                        key={tab.value}
                        component="a"
                        href={tabPath(tab.value)}
                        onClick={keepPlainClickInApp}
                        icon={<span role="img" aria-label={tab.label}>{tab.icon}</span>}
                        iconPosition={isMobile ? 'top' : 'start'}
                        label={isMobile ? tab.mobileLabel : tab.label}
                        sx={{ minWidth: 0 }} // Allow tabs to shrink on mobile
                        value={tab.value}
                    />
                ))}
                {showMoreButton && (
                    <Tab
                        icon={<span role="img" aria-label="More">🔽</span>}
                        iconPosition="start"
                        label="More"
                        value="more"
                        onClick={handleMenuClick}
                    />
                )}
            </Tabs>
            <Menu
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={handleMenuClose}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            >
                {tabs.slice(visibleTabs).map(tab => (
                    <MenuItem
                        key={tab.value}
                        component="a"
                        href={tabPath(tab.value)}
                        selected={tab.value === activeTab}
                        onClick={(event) => {
                            if (!isPlainLeftClick(event)) return;
                            event.preventDefault();
                            onSelect(tab.value);
                            handleMenuClose();
                        }}
                        sx={{
                            color: tab.value === activeTab ? 'primary.main' : 'text.secondary',
                            fontWeight: tab.value === activeTab ? 'bold' : 'medium',
                        }}
                    >
                        <ListItemIcon sx={{
                            minWidth: 36,
                            color: 'inherit' // Inherit color from MenuItem
                        }}>
                            <span role="img" aria-label={tab.label}>{tab.icon}</span>
                        </ListItemIcon>
                        <ListItemText>
                            {tab.label}
                        </ListItemText>
                    </MenuItem>
                ))}
            </Menu>
        </Box>
    );
};

export default TabBar;
