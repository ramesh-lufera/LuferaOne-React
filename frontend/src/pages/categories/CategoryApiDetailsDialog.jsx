/* eslint-disable react/prop-types */
import { CatalogApiDetailsDialog } from '../../components/CatalogApiDetails';

export default function CategoryApiDetailsDialog({ category, show, onHide }) {
  const isProductCategory = category.type === 'product';
  const items = (isProductCategory ? category.products : category.packages) ?? [];

  return <CatalogApiDetailsDialog pagePath={category.page_path} categoryId={category.id}
    kind={isProductCategory ? 'Product' : 'Package'} items={items} show={show} onHide={onHide} />;
}
