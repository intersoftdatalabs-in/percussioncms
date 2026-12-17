<jsp:root xmlns:jsp="http://java.sun.com/JSP/Page"
	xmlns:rxb="urn:jsptagdir:/WEB-INF/tags/banner"
	xmlns:rx="http://rhythmyx.percussion.com/components"
	version="1.2">
	<html>
		<head>
			<meta http-equiv="Content-Type" content="text/html; charset=UTF-8"/>
			<title><jsp:expression>request.getAttribute("pagetitle")</jsp:expression></title>
			<!-- #8344: ui/header.jsp retired; stylesheet links inlined (into banner/error/userstatus). -->
			<link href="/Rhythmyx/sys_resources/css/templates.css" rel="stylesheet" type="text/css"/>
			<link href="/Rhythmyx/rx_resources/css/templates.css" rel="stylesheet" type="text/css"/>
			<link href="/Rhythmyx/rx_resources/css/${rx:getUserCurrentLocale()}/templates.css" rel="stylesheet" type="text/css"/>
			<link href="/Rhythmyx/sys_resources/css/tabs.css" rel="stylesheet" type="text/css"/>
		</head>
		<body>
			<rxb:status/>
		</body>
	</html>
</jsp:root>
