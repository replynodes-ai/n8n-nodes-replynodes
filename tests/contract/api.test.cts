import assert from 'node:assert/strict';
import test from 'node:test';
import { API_BASE_URL, operations } from '../../nodes/ReplyNodes/operations';

const CAPABILITIES_URL =
	process.env.REPLYNODES_CAPABILITIES_URL ?? 'https://api.replynodes.com/v1/capabilities';

/** Operations on hosts that the machine-readable API definition does not describe yet. */
const NOT_IN_SPEC = new Set(['getLogoImage']);

/**
 * Transitional state: brand and logo calls need an API key from 1 February 2027 (replynodes.com/pricing),
 * so the node already requires one. Until that date the live definition still allows anonymous calls
 * for exactly these operations, so only their "needs a key" check accepts either answer. On and after
 * the date the definition must say a key is required, and this exemption no longer applies.
 * Everything else about these operations (host, path, parameters) is still checked.
 */
const KEY_REQUIRED_FROM = Date.parse('2027-02-01T00:00:00Z');
const ANONYMOUS_UNTIL_KEY_DATE = new Set(['getBrand', 'getLogoImage', 'getLogoKit']);

function mayStillBeAnonymous(value: string): boolean {
	return ANONYMOUS_UNTIL_KEY_DATE.has(value) && Date.now() < KEY_REQUIRED_FROM;
}

/**
 * The definition lists the Markdown route as /md/{target} under the md host, but that host serves
 * it at /{target} (documented in llms.txt and on the host itself). Match it to the listed path.
 */
const SPEC_PATH: Record<string, string> = { urlToMarkdown: '/md/{target}' };

interface Parameter {
	$ref?: string;
	name?: string;
	in?: string;
	required?: boolean;
	schema?: { enum?: unknown[]; minimum?: number; maximum?: number };
}

interface SpecOperation {
	parameters?: Parameter[];
	security?: Array<Record<string, string[]>>;
}

interface Capabilities {
	data: {
		document: {
			servers?: Array<{ url: string }>;
			paths: Record<string, { servers?: Array<{ url: string }>; get?: SpecOperation }>;
			components?: { parameters?: Record<string, Parameter> };
		};
		callable_routes: Array<{
			route: string;
			method: string;
			callable: boolean;
			auth_required: boolean;
		}>;
	};
}

test('every operation matches the live ReplyNodes API definition', async () => {
	const response = await fetch(CAPABILITIES_URL, { headers: { Accept: 'application/json' } });
	assert.equal(response.ok, true, `capabilities download failed with HTTP ${response.status}`);
	const { document, callable_routes: routes } = ((await response.json()) as Capabilities).data;
	const defaultServer = document.servers?.[0]?.url;

	for (const op of operations) {
		const label = `${op.resource}/${op.value} (${op.method} ${op.baseURL}${op.path})`;
		const pathItem = document.paths[SPEC_PATH[op.value] ?? op.path];

		if (NOT_IN_SPEC.has(op.value)) {
			const documentedElsewhere = Object.values(document.paths).some((item) =>
				item.servers?.some((s) => s.url === op.baseURL),
			);
			assert.equal(
				documentedElsewhere,
				false,
				`${label} is now in the API definition: remove it from NOT_IN_SPEC so it is checked`,
			);
			continue;
		}

		assert.ok(pathItem, `${label}: path missing from the API definition`);
		const specOp = pathItem[op.method.toLowerCase() as 'get'];
		assert.ok(specOp, `${label}: method missing from the API definition`);

		const server = pathItem.servers?.[0]?.url ?? defaultServer;
		assert.equal(server, op.baseURL, `${label}: host drifted`);

		const parameters = (specOp.parameters ?? []).map((p) => resolve(p, document.components));
		const documented = new Set(parameters.map((p) => `${p.in}:${p.name?.toLowerCase()}`));

		for (const field of op.fields ?? []) {
			const keys = [field.sendAs.key, field.sendAs.urlKey].filter((k): k is string => Boolean(k));
			for (const key of keys) {
				assert.ok(
					documented.has(`${field.sendAs.in}:${key.toLowerCase()}`),
					`${label}: ${field.sendAs.in} parameter "${key}" is not documented`,
				);
			}

			const schema = parameters.find(
				(p) => p.in === field.sendAs.in && p.name?.toLowerCase() === field.sendAs.key.toLowerCase(),
			)?.schema;
			const choices = (field.options ?? []).map((o) => o.value).filter((v) => v !== '');
			if (schema?.enum && choices.length > 0) {
				for (const choice of choices) {
					assert.ok(
						schema.enum.includes(choice),
						`${label}: "${field.name}" offers "${choice}", which the API does not accept (${schema.enum.join(', ')})`,
					);
				}
			}
			const { minValue, maxValue } = field.typeOptions ?? {};
			if (schema?.maximum !== undefined && maxValue !== undefined) {
				assert.ok(
					maxValue <= schema.maximum,
					`${label}: "${field.name}" allows ${maxValue}, above the API maximum ${schema.maximum}`,
				);
			}
			if (schema?.minimum !== undefined && minValue !== undefined) {
				assert.ok(
					minValue >= schema.minimum,
					`${label}: "${field.name}" allows ${minValue}, below the API minimum ${schema.minimum}`,
				);
			}
		}

		for (const parameter of parameters.filter((p) => p.required && p.in !== 'header')) {
			assert.ok(
				op.fields?.some(
					(f) => f.required && f.sendAs.in === parameter.in && f.sendAs.key === parameter.name,
				),
				`${label}: required ${parameter.in} parameter "${parameter.name}" has no required field`,
			);
		}

		const needsKey = (specOp.security ?? []).some((s) => Object.keys(s).length > 0);
		const anonymousOk = mayStillBeAnonymous(op.value);
		if (op.auth === 'required') {
			if (!anonymousOk) {
				assert.equal(
					needsKey,
					true,
					`${label}: marked as keyed but the API allows anonymous calls`,
				);
			}
		} else {
			assert.equal(anonymousOk, false, `${label}: must require a key`);
			assert.equal(needsKey, false, `${label}: the API now requires a key`);
		}

		if (op.baseURL === API_BASE_URL) {
			const route = routes.find((r) => r.route === op.path && r.method === op.method);
			assert.ok(route, `${label}: not in callable_routes`);
			assert.equal(route.callable, true, `${label}: not callable`);
			if (!anonymousOk) {
				assert.equal(
					route.auth_required,
					op.auth === 'required',
					`${label}: auth_required drifted`,
				);
			}
		}
	}
});

function resolve(
	parameter: Parameter,
	components: { parameters?: Record<string, Parameter> } | undefined,
): Parameter {
	if (!parameter.$ref) return parameter;
	const name = parameter.$ref.split('/').at(-1) ?? '';
	return components?.parameters?.[name] ?? parameter;
}
