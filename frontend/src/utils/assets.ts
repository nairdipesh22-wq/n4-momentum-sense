/** Poster images are copies of reference-data/.../Posters/*.jpg served from public/posters. */
export const posterUrl = (fileName: string): string => `${import.meta.env.BASE_URL}posters/${fileName}`;
