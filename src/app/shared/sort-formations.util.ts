import { AgencyDetailsDto } from 'src/app/libs/agency/usecase/dtos/agency-details.dto';
import { FormationDetailsDto } from 'src/app/libs/formation/usecase/dtos/formation-details.dto';

/**
 * 編成を、渡した会社の順（agenciesInThroughServiceOrder）と、会社の中の編成番号の数値順に並べる。
 * API の返す順のままだと、東急・相鉄の一部で番号が前後するため。
 */
export function sortFormations(
    formations: readonly FormationDetailsDto[],
    agencies: readonly AgencyDetailsDto[],
): FormationDetailsDto[] {
    const getIndex = (agencyId: string) =>
        agencies.findIndex((v) => v.agencyId === agencyId);
    return [...formations].sort(
        (a, b) =>
            getIndex(a.agencyId) - getIndex(b.agencyId) ||
            (a.formationNumber ?? '').localeCompare(
                b.formationNumber ?? '',
                undefined,
                { numeric: true },
            ),
    );
}
