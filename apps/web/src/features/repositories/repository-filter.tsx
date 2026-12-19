import { FilterSelect } from '../../components/filter-select';
import { useOrganization } from '../organizations/organization-layout';
import { useTrackedRepositories } from './repositories-api';

export function RepositoryFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { organization } = useOrganization();
  const { data: repositories = [] } = useTrackedRepositories(organization.id);
  return (
    <FilterSelect
      label="Repository"
      value={value}
      onChange={onChange}
      options={[
        ['', 'All repositories'],
        ...repositories.map(({ id, fullName }) => [id, fullName] as const),
      ]}
    />
  );
}
