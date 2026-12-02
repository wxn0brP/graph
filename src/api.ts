import type { PackageInfo } from "./pkg";
import { aggregateDependencies, getPackageInfo } from "./pkg";

const concurrency = 5;
const combineUrl = "https://cdn.jsdelivr.net/combine/";

export async function searchPackages(): Promise<string[]> {
	const packages = await fetch(
		"https://registry.npmjs.com/-/v1/search?text=@wxn0brp&size=100",
	).then(res => res.json());
	return packages.objects.map(({ package: pkg }) => pkg.name);
}

async function mapLimit<T, R>(
	items: T[],
	limit: number,
	fn: (item: T) => Promise<R>,
) {
	const results: R[] = new Array(items.length);
	let next = 0;

	const worker = async () => {
		while (next < items.length) {
			const index = next++;
			results[index] = await fn(items[index]);
		}
	};

	await Promise.all(
		Array.from(
			{
				length: Math.min(limit, items.length),
			},
			worker,
		),
	);
	return results;
}

function splitJsonDocuments(text: string): PackageInfo[] {
	return text
		.split("\n\n")
		.map(chunk => chunk.trim())
		.filter(Boolean)
		.map(chunk => JSON.parse(chunk) as PackageInfo);
}

async function fetchCombined(names: string[]): Promise<PackageInfo[]> {
	const url =
		combineUrl + names.map(name => `npm/${name}/package.json`).join(",");
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`jsDelivr combine failed with status ${response.status}`);
	}

	const documents = splitJsonDocuments(await response.text());
	if (documents.length !== names.length) {
		throw new Error(
			`Expected ${names.length} package.json files, got ${documents.length}`,
		);
	}
	return documents;
}

async function fetchSeparately(names: string[]) {
	return mapLimit(names, concurrency, async name => {
		try {
			return {
				name,
				info: await getPackageInfo(name),
			};
		} catch (e) {
			console.warn(`Skipping ${name}:`, e);
			return null;
		}
	});
}

export async function getInfo() {
	const names = await searchPackages();

	let documents: PackageInfo[];
	try {
		documents = await fetchCombined(names);
	} catch (e) {
		console.warn("Combined fetch failed, falling back to npm registry:", e);
		const infos = await fetchSeparately(names);
		return infos.filter(info => info !== null);
	}

	const byName = new Map(
		documents.map(document => [
			document.name,
			document,
		]),
	);
	const infos = [];
	for (const name of names) {
		const document = byName.get(name);
		if (!document) {
			console.warn(`Missing package.json for ${name}`);
			continue;
		}
		infos.push({
			name,
			info: aggregateDependencies(document),
		});
	}
	return infos;
}
