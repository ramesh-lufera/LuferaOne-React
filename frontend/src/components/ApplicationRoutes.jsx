import PaymentHistoryPage from '../pages/PaymentHistoryPage';
import PaymentDetailsPage from '../pages/PaymentDetailsPage';
import OrderSummaryPage from '../pages/OrderSummaryPage';
import BankDetailsPage from '../pages/BankDetailsPage';
import BackupPage from '../pages/BackupPage';
import BuyForCustomerPage from '../pages/BuyForCustomerPage';
import SubscriptionsPage from '../pages/SubscriptionsPage';
import SubscriptionUpgradePage from '../pages/SubscriptionUpgradePage';
import CartPage from '../pages/CartPage';
import PromotionPage from '../pages/PromotionPage';
import SheetEditorPage from '../pages/SheetEditorPage';
import SheetsPage from '../pages/SheetsPage';
import FormBuilderPage from '../pages/FormBuilderPage';
import WizardPage from '../pages/WizardPage';
import { Navigate, Route, Routes } from 'react-router-dom';
import RequireAuth from './RequireAuth';
import routes from '../data/routes.json';
import AccessDeniedPage from '../pages/AccessDeniedPage';
import ActivityLogPage from '../pages/ActivityLogPage';
import AddUserPage from '../pages/AddUserPage';
import AssignRolePage from '../pages/AssignRolePage';
import CurrenciesPage from '../pages/CurrenciesPage';
import MarketplacePage from '../pages/MarketplacePage';
import ExternalMarketplacePage from '../pages/ExternalMarketplacePage';
import TaxesPage from '../pages/TaxesPage';
import ProductsPage from '../pages/ProductsPage';
import ProductFormPage from '../pages/products/ProductFormPage';
import ProductPage from '../pages/products/ProductPage';
import PackagesPage from '../pages/PackagesPage';
import PackageFormPage from '../pages/packages/PackageFormPage';
import PackagePage from '../pages/packages/PackagePage';
import CategoriesPage from '../pages/categories/CategoriesPage';
import CategoryPage from '../pages/categories/CategoryPage';
import CategorySubscriptionPage from '../pages/categories/CategorySubscriptionPage';
import ExternalCategoryPage from '../pages/categories/external/ExternalCategoryPage';
import CompanyPage from '../pages/CompanyPage';
import CredentialsPage from '../pages/CredentialsPage';
import ErrorPage from '../pages/ErrorPage';
import HomePageOne from '../pages/HomePageOne';
import InvoiceAddPage from '../pages/InvoiceAddPage';
import InvoiceEditPage from '../pages/InvoiceEditPage';
import InvoiceListPage from '../pages/InvoiceListPage';
import InvoicePreviewPage from '../pages/InvoicePreviewPage';
import InvoiceSettingsPage from '../pages/InvoiceSettingsPage';
import MobileSignInPage from '../pages/MobileSignInPage';
import PrivacyPolicyPage from '../pages/PrivacyPolicyPage';
import PrivacyPolicySettingsPage from '../pages/PrivacyPolicySettingsPage';
import RoleAccessPage from '../pages/RoleAccessPage';
import SignInPage from '../pages/SignInPage';
import SignUpPage from '../pages/SignUpPage';
import TermsConditionPage from '../pages/TermsConditionPage';
import TermsConditionSettingsPage from '../pages/TermsConditionSettingsPage';
import ThemeColorsPage from '../pages/ThemeColorsPage';
import UsersGridPage from '../pages/UsersGridPage';
import UsersListPage from '../pages/UsersListPage';
import ViewProfilePage from '../pages/ViewProfilePage';

const pages = { FormBuilderPage, WizardPage, SubscriptionUpgradePage, PaymentHistoryPage, PaymentDetailsPage, OrderSummaryPage, BankDetailsPage, BackupPage, BuyForCustomerPage, SubscriptionsPage, PromotionPage, MarketplacePage, ProductsPage, ProductFormPage, TaxesPage, PackagesPage, PackageFormPage, SheetEditorPage, SheetsPage, AccessDeniedPage, ActivityLogPage, AddUserPage, AssignRolePage, CategoriesPage, CompanyPage, CredentialsPage, CurrenciesPage, ErrorPage, HomePageOne, InvoiceAddPage, InvoiceEditPage, InvoiceListPage, InvoicePreviewPage, InvoiceSettingsPage, PrivacyPolicyPage, PrivacyPolicySettingsPage, RoleAccessPage, SignInPage, SignUpPage, TermsConditionPage, TermsConditionSettingsPage, ThemeColorsPage, UsersGridPage, UsersListPage, ViewProfilePage };

export default function ApplicationRoutes() {
  const renderRoutes = (access) => routes.filter((route) => route.access === access).map(({ path, page }) => {
    const Page = pages[page];
    return <Route key={path} path={path} element={<Page />} />;
  });
  return <Routes>
    <Route element={<RequireAuth />}>
      {renderRoutes('protected')}
      <Route path="/cart" element={<CartPage />} />
      <Route path="/products/:filename" element={<ProductPage />} />
      <Route path="/packages/:filename" element={<PackagePage />} />
      <Route path="/categories/:filename/subscriptions/:id" element={<CategorySubscriptionPage />} />
      <Route path="/categories/:filename" element={<CategoryPage />} />
    </Route>
    <Route element={<RequireAuth allowGuest />}>{renderRoutes('legal')}</Route>
    <Route path="/external/products/:filename" element={<ProductPage external />} />
    <Route path="/external/packages/:filename" element={<PackagePage external />} />
    <Route path="/external/categories/:filename" element={<ExternalCategoryPage />} />
    <Route path="/mobile-sign-in" element={<MobileSignInPage />} />
    <Route path="/external/marketplace" element={<ExternalMarketplacePage />} />
    {renderRoutes('public')}
    <Route path="*" element={<Navigate to="/404" replace />} />
  </Routes>;
}
