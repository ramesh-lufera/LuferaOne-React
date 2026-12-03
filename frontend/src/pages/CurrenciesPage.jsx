import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import CurrenciesLayer from '../components/CurrenciesLayer';

export default function CurrenciesPage() {
  return (
    <MasterLayout>
      <div className="currencies-page">
        <ModulePageHeader title="Currencies" />
        <CurrenciesLayer />
      </div>
    </MasterLayout>
  );
}
