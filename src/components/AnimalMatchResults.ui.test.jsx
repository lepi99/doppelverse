import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AnimalMatchResults, { describeMatch, parsePhotoCredit } from './AnimalMatchResults.jsx';

describe('describeMatch', () => {
    it('formats category and feature display labels cleanly', () => {
        expect(describeMatch({ category: 'Ears (hears)', feature: 'Size', value: 'Medium' }))
            .toBe('Ears · Size: Medium');
        expect(describeMatch({ category: 'Eyelashes', feature: 'Length (Size)', value: 'Long' }))
            .toBe('Eyelashes · Length: Long');
        expect(describeMatch({ category: 'Eyelashes', feature: 'Density (Sparse/Normal/Full)', value: 'Full / Lush' }))
            .toBe('Eyelashes · Density: Full / Lush');
        expect(describeMatch({ category: 'Cranio-Facial Angle', feature: 'Profile Angle', value: 'Average / Proportional Profile' }))
            .toBe('Face Profile · Profile Angle: Average / Proportional Profile');
        expect(describeMatch({ category: 'Overall Jaw/Mouth Appearance', feature: 'Bite', value: 'Proportional' }))
            .toBe('Jaw & Mouth · Bite: Proportional');
        expect(describeMatch({ category: 'Eyebrows', feature: 'Thickness', value: 'Thick / Bushy' }))
            .toBe('Eyebrows · Thickness: Thick / Bushy');
    });
});

describe('parsePhotoCredit', () => {
    it('extracts Wikimedia Commons label for bare Commons URLs', () => {
        expect(parsePhotoCredit('https://commons.wikimedia.org/wiki/File:David.jpg')).toEqual({
            label: 'Wikimedia Commons',
            url: 'https://commons.wikimedia.org/wiki/File:David.jpg',
        });
    });

    it('extracts author/license label and URL from combined attribution strings', () => {
        expect(parsePhotoCredit('Jane Doe (CC BY 4.0) — https://commons.wikimedia.org/wiki/File:Portrait.jpg')).toEqual({
            label: 'Jane Doe (CC BY 4.0)',
            url: 'https://commons.wikimedia.org/wiki/File:Portrait.jpg',
        });
    });

    it('returns plain text credits without a URL and null for empty credits', () => {
        expect(parsePhotoCredit('Unsplash')).toEqual({ label: 'Unsplash', url: null });
        expect(parsePhotoCredit('')).toBeNull();
    });
});

describe('AnimalMatchResults', () => {
    it('renders cleaned feature chips and a clickable photo credit link', () => {
        render(
            <AnimalMatchResults
                imageUrl="blob:user"
                matches={[
                    {
                        name: 'Siberian Husky',
                        type: 'Dog Breed',
                        photo: '/animal-photos/siberian-husky.jpg',
                        photoCredit: 'Jane Doe (CC BY 4.0) — https://commons.wikimedia.org/wiki/File:Husky.jpg',
                        percent: 88,
                        matches: [
                            { category: 'Ears (hears)', feature: 'Size', value: 'Medium' },
                            { category: 'Eyebrows', feature: 'Thickness', value: 'Average / Medium' },
                        ],
                    },
                ]}
            />,
        );

        expect(screen.getByText('Ears · Size: Medium')).toBeInTheDocument();
        expect(screen.queryByText(/hears/i)).not.toBeInTheDocument();
        const creditLink = screen.getByRole('link', { name: 'Jane Doe (CC BY 4.0)' });
        expect(creditLink).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/File:Husky.jpg');
        expect(creditLink).toHaveAttribute('target', '_blank');
    });

    it('lets users click a runner-up to compare it side-by-side and return to #1', async () => {
        const user = userEvent.setup();
        render(
            <AnimalMatchResults
                imageUrl="blob:user"
                matches={[
                    {
                        name: 'Siberian Husky',
                        type: 'Dog Breed',
                        percent: 91,
                        matches: [{ category: 'Eyes', feature: 'Size', value: 'Large' }],
                    },
                    {
                        name: 'Red Fox',
                        type: 'Jungle Animal',
                        percent: 84,
                        matches: [{ category: 'Nose', feature: 'Shape', value: 'Straight' }],
                    },
                ]}
            />,
        );

        expect(screen.getByText('91% match')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: /Red Fox/ }));

        expect(screen.getByText('Runner-up #2')).toBeInTheDocument();
        expect(screen.getByText('84% match')).toBeInTheDocument();
        expect(screen.getByText('Nose · Shape: Straight')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Back to #1' }));
        expect(screen.getByText('91% match')).toBeInTheDocument();
    });

    it('expands and collapses extra matched feature chips', async () => {
        const user = userEvent.setup();
        const manyMatches = Array.from({ length: 10 }, (_, idx) => ({
            category: 'Eyes',
            feature: `Trait ${idx + 1}`,
            value: `Val ${idx + 1}`,
        }));

        render(
            <AnimalMatchResults
                imageUrl="blob:user"
                matches={[{ name: 'Greyhound', type: 'Dog Breed', percent: 95, matches: manyMatches }]}
            />,
        );

        expect(screen.queryByText('Eyes · Trait 10: Val 10')).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: '+2 more' }));
        expect(screen.getByText('Eyes · Trait 10: Val 10')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Show less' }));
        expect(screen.queryByText('Eyes · Trait 10: Val 10')).not.toBeInTheDocument();
    });
});
