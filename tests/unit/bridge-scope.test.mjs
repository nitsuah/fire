import { describe, it, expect } from 'vitest';
import { toolsForScope } from '../../app/bridge-scope.mjs';

describe('toolsForScope', () => {
    it('toolsForScope([]) gives []', () => {
        expect(toolsForScope([])).toEqual(new Set());
    });

    it('toolsForScope(null) gives []', () => {
        expect(toolsForScope(null)).toEqual(new Set());
    });

    it('toolsForScope(invalid) gives []', () => {
        expect(toolsForScope('invalid')).toEqual(new Set());
    });

    it('toolsForScope(["summary"]) gives ["fire_status_summary","get_net_worth","get_net_worth_trend","get_projection_settings","get_swr_sensitivity","get_emergency_runway"]', () => {
        expect(toolsForScope(['summary'])).toEqual(
            new Set([
                'fire_status_summary',
                'get_net_worth',
                'get_net_worth_trend',
                'get_projection_settings',
                'get_swr_sensitivity',
                'get_emergency_runway',
            ]),
        );
    });

    it('toolsForScope(["summary","transactions"]) gives ["fire_status_summary","get_net_worth","get_net_worth_trend","get_projection_settings","get_swr_sensitivity","get_emergency_runway","get_transactions","get_recurring_charges"]', () => {
        expect(toolsForScope(['summary', 'transactions'])).toEqual(
            new Set([
                'fire_status_summary',
                'get_net_worth',
                'get_net_worth_trend',
                'get_projection_settings',
                'get_swr_sensitivity',
                'get_emergency_runway',
                'get_transactions',
                'get_recurring_charges',
            ]),
        );
    });

    it('toolsForScope(["summary","unknown_group"]) gives ["fire_status_summary","get_net_worth","get_net_worth_trend","get_projection_settings","get_swr_sensitivity","get_emergency_runway"]', () => {
        expect(toolsForScope(['summary', 'unknown_group'])).toEqual(
            new Set([
                'fire_status_summary',
                'get_net_worth',
                'get_net_worth_trend',
                'get_projection_settings',
                'get_swr_sensitivity',
                'get_emergency_runway',
            ]),
        );
    });
});
