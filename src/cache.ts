const cache = new Map<string, Promise<unknown>>();

export async function getCache<T>(
	name: string,
	callback: (...args: any[]) => Promise<T>,
	...args: any[]
): Promise<T> {
	const cached = cache.get(name);
	if (cached) return cached as Promise<T>;

	const promise = callback(...args).catch(error => {
		cache.delete(name);
		throw error;
	});
	cache.set(name, promise);
	return promise;
}
