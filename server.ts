// roam-test: keeps no state
// The server part: the owner's answer about counting (kept), the directory for the owner's page and for the agents'
// tools, and the tools' switches. All requests to plugins-for-pi.directory start here.
import {
	allow,
	constant,
	contribute,
	defineFacet,
	deny,
	method,
	obj,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { admitOwner, Http, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { AgentDirectory, Directory, DirectoryTools, Share, TOOLS } from "./contract.ts";
import { discard, download } from "./download.ts";
import { directoryPlugin } from "./plugin.ts";
import * as site from "./site.ts";

const Answer = obj({ share: Share });
const AnswerDoc = directoryPlugin.document("answer", {
	version: 1,
	schema: Answer,
	initial: () => ({ share: "unasked" as const }),
	persist: true,
	checkpointWhen: () => true,
});
/** The owner's answer, one for the Pi. */
const Store = directoryPlugin.local("store", {
	version: 1,
	params: {},
	members: { answer: Answer, set: method(Answer, obj({})) },
});
const Switches = directoryPlugin.thingValue(DirectoryTools, "switches", switchesValue(TOOLS));

export default defineFacet((host) => {
	// the map is the site's own page in a frame
	contribute(host, directoryPlugin.id("map-frame"), (self) =>
		self.contribute(Http, { csp: { "frame-src": [new URL(site.SITE).origin] } }),
	);
	serveToolSwitches(host, DirectoryTools, TOOLS, Switches);
	host.serve(Store, (_params, self) => {
		const doc = self.document(AnswerDoc);
		return {
			answer: self.derive([doc], ([value]) => value),
			set: async ({ share }, ctx) => {
				await doc.change((draft) => {
					draft.share = share;
				}, ctx);
				return {};
			},
		};
	});
	host.serve(
		Directory,
		(_params, _principal, _admitted, self) => {
			const store = self.get(Store, {});
			const runtime = self.registry(ServerRuntime);
			return {
				share: self.derive([store.answer], ([a]) => a.share),
				start: () => site.start(),
				search: (args) => site.search(args),
				complete: ({ q }) => site.complete(q),
				list: ({ id }) => site.list(id),
				plugin: ({ id }) => site.plugin(id),
				pictures: async ({ paths }) => {
					const got = await Promise.all(
						[...new Set(paths)].slice(0, 12).map(async (path) => ({ path, data: await site.picture(path) })),
					);
					return got.flatMap(({ path, data }) => (data === undefined ? [] : [{ path, data }]));
				},
				download: async ({ id }) => ({ folder: await download(runtime.value.home, (await site.plugin(id)).code) }),
				discard: async ({ id }) => {
					await discard(runtime.value.home, (await site.plugin(id)).code);
					return {};
				},
				setShare: (args, ctx) => store.set(args, ctx),
				count: async ({ id, did, version }) => ({
					sent: store.answer.value.share === "yes" && (await site.count(id, did, version)),
				}),
			};
		},
		{ admit: admitOwner },
	);
	host.serve(AgentDirectory, () => ({ search: (args) => site.search(args), plugin: ({ id }) => site.plugin(id) }), {
		admit: agentsOnly,
	});
});

function agentsOnly(_params: object, principal: PiRoamPrincipal) {
	return constant(principal.kind === "worker" ? allow({}) : deny("piplugins.directory: a session's agents only"));
}
