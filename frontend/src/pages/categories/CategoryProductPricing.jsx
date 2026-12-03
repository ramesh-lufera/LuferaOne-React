/* eslint-disable react/prop-types */
import { Link } from 'react-router-dom';

export default function CategoryProductPricing({ products, external = false }) {
  return (
    <div className="category-product-grid">
      {products.map((product) => (
        <Link className="category-product-card" key={product.id} to={product.page_path} aria-label={product.name}>
          {product.product_image_url && <img src={product.product_image_url} alt="" />}
          <div className="category-product-card-details">
            <h3>{product.name}</h3>
            {external && product.price === null ? (
              <p>Sign in to view pricing</p>
            ) : (
              <p><strong>Price</strong> : ₹{Number(product.price).toFixed(2)}</p>
            )}
            <p><strong>Validity</strong> : {product.duration_value} {product.duration_unit}{Number(product.duration_value) === 1 ? '' : 's'}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}
