import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import PhotoPrivacyNotice from './PhotoPrivacyNotice.jsx';

describe('PhotoPrivacyNotice', () => {
    it('says a photo is analysed but not stored in analyze mode', () => {
        render(<PhotoPrivacyNotice mode="analyze" />);
        expect(screen.getByTestId('photo-privacy-notice')).toHaveTextContent(/Gemini/);
        expect(screen.getByTestId('photo-privacy-notice')).toHaveTextContent(/does not store it/);
    });

    it('says the photo becomes a public post in save mode', () => {
        render(<PhotoPrivacyNotice mode="save" />);
        expect(screen.getByTestId('photo-privacy-notice')).toHaveTextContent(/public post that anyone can view/);
    });

    it('warns about sharing rights in publish mode', () => {
        render(<PhotoPrivacyNotice mode="publish" />);
        expect(screen.getByTestId('photo-privacy-notice')).toHaveTextContent(/right to share/);
    });

    it('renders nothing for an unknown mode', () => {
        const { container } = render(<PhotoPrivacyNotice mode="other" />);
        expect(container).toBeEmptyDOMElement();
    });
});
