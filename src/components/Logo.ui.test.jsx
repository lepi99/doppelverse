import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import Logo from './Logo.jsx';

function mockMatchMedia(matches) {
    const listeners = new Set();
    const mediaQueryList = {
        matches,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: vi.fn((_event, cb) => listeners.add(cb)),
        removeEventListener: vi.fn((_event, cb) => listeners.delete(cb)),
        trigger(nextMatches) {
            mediaQueryList.matches = nextMatches;
            listeners.forEach((cb) => cb({ matches: nextMatches }));
        },
    };
    window.matchMedia = vi.fn(() => mediaQueryList);
    return mediaQueryList;
}

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete window.matchMedia;
});

describe('Logo', () => {
    it('does not render an h1 so page tabs own the single h1 heading', () => {
        render(<Logo />);
        expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
        expect(screen.getByText('D')).toBeInTheDocument();
    });

    it('skips the wobble animation when prefers-reduced-motion is enabled', () => {
        vi.useFakeTimers();
        vi.spyOn(Math, 'random').mockReturnValue(0.1);
        mockMatchMedia(true);

        render(<Logo />);
        const icon = screen.getByText('D');
        expect(icon.style.transform).toBe('scaleX(-1) rotate(0deg)');
        expect(icon.style.transition).toBe('none');

        act(() => {
            vi.advanceTimersByTime(10000);
        });
        expect(icon.style.transform).toBe('scaleX(-1) rotate(0deg)');
    });

    it('wobbles periodically when reduced motion is not requested', () => {
        vi.useFakeTimers();
        vi.spyOn(Math, 'random').mockReturnValue(0.1);
        mockMatchMedia(false);

        render(<Logo />);
        const icon = screen.getByText('D');

        act(() => {
            vi.advanceTimersByTime(5000);
        });
        expect(icon.style.transform).not.toBe('scaleX(-1) rotate(0deg)');
    });
});
