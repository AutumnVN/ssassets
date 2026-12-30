import { spawnSync } from 'child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, copyFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';

const ROOT = './export';
const CONTAINERS = ['assets/assetbundles', 'assets/assetbundles_en'];

const TYPES = [
    { name: 'icon', bundles: /^icon-/ },
    { name: 'image', bundles: /^image-/ },
    { name: 'ui_activity', bundles: /^ui_activity/ },
    {
        name: 'ui_commonex',
        bundles: /^ui_commonex\.unity3d$/,
        assetType: 'sprite',
        names: ['^zs_', '^icon_', '^rare_character_skill_', '^db_common_element_skill_'],
        regex: true,
        container: 'assets/assetbundles/ui/commonex/template',
    },
];

const UNSTABLE = /_#\d+(\.[^.]+)$/;

const source = process.argv[2] ?? './ResourceTool/output/Unpack/EN/win';

console.log(`Exporting ${source}`);

const bundles = readdirSync(source).filter((name) => name.endsWith('.unity3d'));
const work = mkdtempSync(join(tmpdir(), 'ssassets-export-'));

try {
    for (const type of TYPES) {
        const selected = bundles.filter((name) => type.bundles.test(name));
        if (selected.length === 0) {
            console.log(`No ${type.name} bundle found`);
            continue;
        }

        const input = join(work, type.name, 'in');
        const output = join(work, type.name, 'out');
        mkdirSync(input, { recursive: true });
        for (const name of selected) copyFileSync(join(source, name), join(input, name));

        console.log(`Exporting ${selected.length} ${type.name} bundle(s)`);

        const args = ['./assetStudioMod/AssetStudioModCLI.dll', input, '-t', type.assetType ?? 'tex2d', '-o', output, '--image-format', 'webp'];
        if (type.names) {
            args.push('--filter-by-name', type.regex ? type.names.join('|') : type.names.join(','));
            if (type.regex) args.push('--filter-with-regex');
        }
        const res = spawnSync('dotnet', args, { stdio: 'inherit' });
        if (res.status !== 0) {
            console.error(`Export failed for ${type.name} (exit code ${res.status}, signal ${res.signal})`);
            process.exit(1);
        }

        if (type.container) {
            const from = join(output, type.container);
            if (!existsSync(from)) continue;
            const to = join(ROOT, type.container);
            mkdirSync(dirname(to), { recursive: true });
            cpSync(from, to, { recursive: true, force: true });
        } else {
            for (const container of CONTAINERS) {
                const from = join(output, container, type.name);
                if (!existsSync(from)) continue;
                const to = join(ROOT, container, type.name);
                mkdirSync(dirname(to), { recursive: true });
                cpSync(from, to, { recursive: true, force: true });
            }
        }
    }
} finally {
    rmSync(work, { recursive: true, force: true });
}

for (const type of TYPES) {
    const dirs = type.container
        ? [`${ROOT}/${type.container}`]
        : CONTAINERS.map((container) => `${ROOT}/${container}/${type.name}`);
    for (const dir of dirs) {
        const dropped = dropUnstable(dir);
        if (dropped) console.log(`Dropped ${dropped} duplicate id file(s) from ${dir}`);
    }
}

function dropUnstable(dir) {
    if (!existsSync(dir)) return 0;
    let dropped = 0;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = `${dir}/${entry.name}`;
        if (entry.isDirectory()) {
            dropped += dropUnstable(full);
        } else if (UNSTABLE.test(entry.name)) {
            if (existsSync(full.replace(UNSTABLE, '$1'))) {
                rmSync(full);
                dropped++;
            } else {
                console.log(`Kept ${entry.name}, no stable counterpart`);
            }
        }
    }
    return dropped;
}
