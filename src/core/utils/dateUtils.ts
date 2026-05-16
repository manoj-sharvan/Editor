export const formatGalleryDate = (dateValue: any): string => {
    if (!dateValue) return '';
    
    let d = new Date(dateValue);

    // Fallback if parsing fails
    if (isNaN(d.getTime())) {
        // 1. Timestamp as string (e.g. "1715610000000")
        if (typeof dateValue === 'string' && /^\d+$/.test(dateValue)) {
            d = new Date(parseInt(dateValue, 10));
        }
        // 2. Firebase Timestamp object (or similar)
        else if (typeof dateValue === 'object' && dateValue !== null) {
            if ('seconds' in dateValue) {
                d = new Date(dateValue.seconds * 1000);
            } else if ('_seconds' in dateValue) {
                d = new Date(dateValue._seconds * 1000);
            } else if (typeof dateValue.toDate === 'function') {
                d = dateValue.toDate();
            }
        }
    }

    // If still invalid, check if it's already a formatted string from the API (like "13-05-2026 12:56 PM (UTC)")
    // If it is, just strip "(UTC)" and return it safely.
    if (isNaN(d.getTime())) {
        if (typeof dateValue === 'string') {
            return dateValue.replace(/\s*\(UTC\)\s*$/i, '');
        }
        return 'Invalid Date';
    }

    const pad = (n: number) => n.toString().padStart(2, '0');
    // Usually local time is preferred.
    const day = pad(d.getDate());
    const month = pad(d.getMonth() + 1);
    const year = d.getFullYear();

    let hours = d.getHours();
    const minutes = pad(d.getMinutes());
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12; // the hour '0' should be '12'
    const hoursStr = pad(hours);

    // Example: 13-05-2026 12:56 PM
    return `${day}-${month}-${year} ${hoursStr}:${minutes} ${ampm}`;
};
