
from app.db.session import Base

# Import all models so SQLAlchemy can register their tables.
from app.models.user import User
from app.models.property import Property

# Add other models here when they are created.
# Example:
# from app.models.booking import Booking
# from app.models.review import Review
