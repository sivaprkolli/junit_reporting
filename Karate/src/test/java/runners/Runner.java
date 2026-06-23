package runners;

import com.intuit.karate.junit5.Karate;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.stream.Stream;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.Transformer;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.junit.jupiter.api.AfterAll;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

public class Runner {

    private static final Path KARATE_REPORT_DIR = Paths.get("target", "karate-reports");

    @Karate.Test
    Karate runTest() {
        return Karate.run("classpath:features/user.feature")
            .outputJunitXml(true);
    }

    @AfterAll
    static void formatJunitReports() throws Exception {
        if (!Files.isDirectory(KARATE_REPORT_DIR)) {
            return;
        }
        try (Stream<Path> files = Files.list(KARATE_REPORT_DIR)) {
            files
                .filter(path -> path.getFileName().toString().endsWith(".xml"))
                .forEach(path -> {
                    try {
                        formatXml(path);
                    } catch (Exception exception) {
                        throw new IllegalStateException("Failed to format JUnit report: " + path, exception);
                    }
                });
        }
    }

    private static void formatXml(Path reportPath) throws Exception {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
        factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        factory.setExpandEntityReferences(false);

        DocumentBuilder builder = factory.newDocumentBuilder();
        Document document = builder.parse(reportPath.toFile());
        NodeList failures = document.getElementsByTagName("failure");
        for (int index = 0; index < failures.getLength(); index++) {
            Element failure = (Element) failures.item(index);
            failure.setTextContent("");
            failure.setAttribute("message", shortenFailureMessage(failure.getAttribute("message")));
        }

        TransformerFactory transformerFactory = TransformerFactory.newInstance();
        Transformer transformer = transformerFactory.newTransformer();
        transformer.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION, "no");
        transformer.setOutputProperty(OutputKeys.INDENT, "yes");
        transformer.setOutputProperty("{http://xml.apache.org/xslt}indent-amount", "2");
        transformer.transform(new DOMSource(document), new StreamResult(reportPath.toFile()));
    }

    private static String shortenFailureMessage(String message) {
        if (message == null || message.isBlank()) {
            return "";
        }

        String marker = ", response";
        int markerIndex = message.indexOf(marker);
        if (markerIndex >= 0) {
            return message.substring(0, markerIndex).trim() + ",";
        }

        return message;
    }
}
