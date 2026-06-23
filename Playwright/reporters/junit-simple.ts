import type {
    FullConfig,
    FullResult,
    Reporter,
    Suite,
    TestCase,
    TestResult,
} from '@playwright/test/reporter';
import * as fs from 'fs';
import * as path from 'path';

interface TestEntry {
    classname: string;
    name: string;
    time: number;
    failure?: { message: string; type: string };
    skipped: boolean;
}

interface SuiteEntry {
    name: string;
    timestamp: string;
    hostname: string;
    tests: TestEntry[];
    time: number;
}

class JUnitSimpleReporter implements Reporter {
    private config!: FullConfig;
    private suite!: Suite;
    private outputFile: string;
    private startTime!: number;

    constructor(options: { outputFile?: string } = {}) {
        this.outputFile = options.outputFile ?? 'junit-simple.xml';
    }

    onBegin(config: FullConfig, suite: Suite) {
        this.config = config;
        this.suite = suite;
        this.startTime = Date.now();
    }

    onEnd(_result: FullResult) {
        const suiteEntries: SuiteEntry[] = [];

        // Root → project suites → file suites → tests
        for (const projectSuite of this.suite.suites) {
            const projectName = projectSuite.title; // e.g. "chromium"

            for (const fileSuite of projectSuite.suites) {
                const entry: SuiteEntry = {
                    name: fileSuite.title,   // file name e.g. "example.spec.ts"
                    timestamp: new Date(this.startTime).toISOString(),
                    hostname: projectName,
                    tests: [],
                    time: 0,
                };

                const allTests = this.collectTests(fileSuite);
                for (const { test, result } of allTests) {
                    const duration = result.duration / 1000;
                    entry.time += duration;

                    const testEntry: TestEntry = {
                        classname: fileSuite.title, // file name e.g. "example.spec.ts"
                        name: test.title,
                        time: duration,
                        skipped: result.status === 'skipped',
                    };

                    if (result.status === 'failed' || result.status === 'timedOut') {
                        const error = result.errors[0];
                        const rawMessage = this.stripAnsi(error?.message?.split('\n')[0] ?? 'Test failed');
                        const type = this.inferType(rawMessage);
                        testEntry.failure = { message: this.escapeXml(rawMessage), type };
                    }

                    entry.tests.push(testEntry);
                }

                suiteEntries.push(entry);
            }
        }

        const totalTests = suiteEntries.reduce((s, e) => s + e.tests.length, 0);
        const totalFailures = suiteEntries.reduce(
            (s, e) => s + e.tests.filter((t) => t.failure).length,
            0
        );
        const totalSkipped = suiteEntries.reduce(
            (s, e) => s + e.tests.filter((t) => t.skipped).length,
            0
        );
        const totalTime = (Date.now() - this.startTime) / 1000;

        const lines: string[] = [];
        lines.push('<?xml version="1.0" encoding="UTF-8"?>');
        lines.push(
            `<testsuites id="" name="" tests="${totalTests}" failures="${totalFailures}" skipped="${totalSkipped}" errors="0" time="${totalTime.toFixed(6)}">`
        );

        for (const s of suiteEntries) {
            const failures = s.tests.filter((t) => t.failure).length;
            const skipped = s.tests.filter((t) => t.skipped).length;
            lines.push(
                `  <testsuite name="${this.escapeXml(s.name)}" timestamp="${s.timestamp}" hostname="${this.escapeXml(s.hostname)}" tests="${s.tests.length}" failures="${failures}" skipped="${skipped}" time="${s.time.toFixed(3)}" errors="0">`
            );

            for (const t of s.tests) {
                if (t.skipped) {
                    lines.push(
                        `    <testcase name="${this.escapeXml(t.name)}" classname="${this.escapeXml(t.classname)}" time="${t.time.toFixed(3)}">`
                    );
                    lines.push('      <skipped/>');
                    lines.push('    </testcase>');
                } else if (t.failure) {
                    lines.push(
                        `    <testcase name="${this.escapeXml(t.name)}" classname="${this.escapeXml(t.classname)}" time="${t.time.toFixed(3)}">`
                    );
                    lines.push(
                        `      <failure message="${t.failure.message}" type="${t.failure.type}"/>`
                    );
                    lines.push('    </testcase>');
                } else {
                    lines.push(
                        `    <testcase name="${this.escapeXml(t.name)}" classname="${this.escapeXml(t.classname)}" time="${t.time.toFixed(3)}"/>`
                    );
                }
            }

            lines.push('  </testsuite>');
        }

        lines.push('</testsuites>');

        const output = lines.join('\n');
        const outputPath = path.resolve(this.outputFile);
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });
        fs.writeFileSync(outputPath, output, 'utf-8');
    }

    private collectTests(suite: Suite): { test: TestCase; result: TestResult }[] {
        const results: { test: TestCase; result: TestResult }[] = [];
        for (const test of suite.tests) {
            const result = test.results[test.results.length - 1];
            if (result) results.push({ test, result });
        }
        for (const child of suite.suites) {
            results.push(...this.collectTests(child));
        }
        return results;
    }

    private inferType(message: string): string {
        if (message.toLowerCase().includes('timeout')) return 'TimeoutError';
        const m = message.match(/expect\(locator\)\.([\w.]+)/);
        if (m) return `expect.${m[1]}`;
        return 'Error';
    }

    // Strip ANSI escape codes
    private stripAnsi(str: string): string {
        // eslint-disable-next-line no-control-regex
        return str.replace(/\x1B\[[0-9;]*[mGKHF]/g, '');
    }

    private escapeXml(str: string): string {
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }
}

export default JUnitSimpleReporter;
