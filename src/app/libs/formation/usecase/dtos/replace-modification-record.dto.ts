export interface ReplaceModificationRecordDto {
    vehicleId: string;
    modifiedOn: string | null;
    kind: string;
    value: string | null;
    description: string | null;
}
