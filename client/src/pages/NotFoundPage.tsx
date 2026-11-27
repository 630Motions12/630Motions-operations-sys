import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { Button } from '../components/ui';

export default function NotFoundPage() {
  return (
    <div className="empty" style={{ minHeight: '55vh' }}>
      <span className="empty-icon">
        <Compass size={24} />
      </span>
      <strong>Page not found</strong>
      <p>The page you were looking for does not exist or you no longer have access to it.</p>
      <Link to="/" style={{ marginTop: 12 }}>
        <Button variant="gold" icon={<ArrowLeft size={15} />}>
          Back to dashboard
        </Button>
      </Link>
    </div>
  );
}
