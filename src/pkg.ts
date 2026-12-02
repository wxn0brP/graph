export interface PackageInfo {
	name: string;
	version: string;
	dependencies: Record<string, string>;
	devDependencies: Record<string, string>;
	peerDependencies: Record<string, string>;
	peerDependenciesMeta?: Record<
		string,
		{
			optional: boolean;
		}
	>;
}

export interface AggregatedDependencies {
	version: string;
	deps: Record<string, string>;
	dev: Record<string, string>;
	opt: Record<string, string>;
	peer: Record<string, string>;
}

export function aggregateDependencies(
	data: PackageInfo,
): AggregatedDependencies {
	const {
		version,
		dependencies = {},
		devDependencies = {},
		peerDependencies = {},
		peerDependenciesMeta = {},
	} = data;

	const opt: Record<string, string> = {};
	const peer: Record<string, string> = {};

	for (const [pkg, version] of Object.entries(peerDependencies)) {
		const meta = peerDependenciesMeta[pkg];
		if (meta && meta.optional === true) {
			opt[pkg] = version;
		} else {
			peer[pkg] = version;
		}
	}

	return {
		version,
		deps: dependencies,
		dev: devDependencies,
		opt,
		peer,
	};
}

async function fetchWithRetry(url: string, attempts = 3): Promise<Response> {
	for (let attempt = 0; ; attempt++) {
		const response = await fetch(url);
		const retryable = response.status === 429 || response.status >= 500;
		if (!retryable || attempt >= attempts - 1) return response;

		const retryAfter = Number(response.headers.get("retry-after"));
		await new Promise(resolve =>
			setTimeout(resolve, (retryAfter || 2 ** attempt) * 1000),
		);
	}
}

export async function getPackageInfo(
	npmPackageName: string,
): Promise<AggregatedDependencies> {
	const url = `https://registry.npmjs.org/${npmPackageName}/latest`;
	let response: Response;
	try {
		response = await fetchWithRetry(url);
		if (!response.ok) {
			throw new Error(`HTTP error! status: ${response.status}`);
		}
	} catch (e) {
		throw new Error(
			`Failed to fetch package info for "${npmPackageName}": ${e}`,
		);
	}

	let data: PackageInfo;
	try {
		data = await response.json();
	} catch (e) {
		throw new Error(
			`Invalid JSON response for package "${npmPackageName}": ${e}`,
		);
	}

	return aggregateDependencies(data);
}
