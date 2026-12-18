import java.sql.DriverManager;
import java.util.Properties;

class CheckRdsConnection {
    public static void main(String[] args) {
        var settings = new Properties();
        settings.setProperty("user", System.getenv("YUNNAO_DB_USER"));
        settings.setProperty("password", System.getenv("YUNNAO_DB_PASSWORD"));
        settings.setProperty("connectTimeout", "7");
        settings.setProperty("socketTimeout", "7");
        try (var connection = DriverManager.getConnection(System.getenv("YUNNAO_DB_URL"), settings);
             var statement = connection.createStatement();
             var result = statement.executeQuery("""
                     SELECT current_database() = 'cloud_brain_diagnosis'
                         AND has_schema_privilege('public', 'CREATE')
                         AND pg_has_role(relowner, 'USAGE')
                     FROM pg_catalog.pg_class
                     WHERE oid = 'public.registration'::regclass
                     """)) {
            if (!result.next() || !result.getBoolean(1)) {
                System.err.println("RDS account cannot apply the scheduling migration.");
                System.exit(1);
            }
        } catch (Exception e) {
            System.err.println("Could not validate the RDS login and schema permissions. Check the database password and connection.");
            System.exit(1);
        }
    }
}
