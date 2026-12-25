import { RECORDS_OPERATION_ROUTES } from './records-operation/records-operation.route';
import { RECORDS_ROUTES } from './records.route';

describe('records routes', () => {
    it("'formation/edit' は 'formation' より前にある", () => {
        const paths = RECORDS_ROUTES.map((r) => r.path);

        expect(paths).toContain('formation/edit');
        expect(paths.indexOf('formation/edit')).toBeLessThan(
            paths.indexOf('formation'),
        );
    });

    it("'operation' が読み込める", async () => {
        const route = RECORDS_ROUTES.find((r) => r.path === 'operation');
        const children = await (
            route?.loadChildren as () => Promise<unknown>
        )();
        expect(children).toBe(RECORDS_OPERATION_ROUTES);
    });
});
