
/**
 * Converts a File object to a Base64 string for the Gemini API.
 * @param {File} file
 * @returns {Promise<{inlineData: {data: string, mimeType: string}}>}
 */
export const fileToGenerativePart = (file) => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
            if (!reader.result) return reject(new Error("File read failed."));
            const base64Data = reader.result.split(',')[1];
            resolve({
                inlineData: {
                    data: base64Data,
                    mimeType: file.type,
                }
            });
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
};
