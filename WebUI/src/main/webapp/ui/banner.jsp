<%@page contentType="text/html; charset=utf-8" import="org.apache.commons.lang3.StringUtils"%>
<%@ taglib uri="http://rhythmyx.percussion.com/components" prefix="rxcomp"%>
<%@ taglib uri="http://java.sun.com/jsp/jstl/functions" prefix="fn" %>	
<%@ taglib tagdir="/WEB-INF/tags/banner" prefix="rxb"%>
<%@ taglib uri="http://rhythmyx.percussion.com/components" prefix="rx"%>


<%
	String pname = request.getParameter("sys_pagename");

	if (StringUtils.isNotBlank(pname))
	{
	   session.setAttribute("sys_pagename", pname);
	}
%>

<html>
<head>
	<meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>
	<title>${fn:escapeXml(pagetitle)}</title>
	<%-- #8344: ui/header.jsp retired; stylesheet links inlined (into banner/error/userstatus). --%>
	<link href="/Rhythmyx/sys_resources/css/templates.css" rel="stylesheet" type="text/css"/>
	<link href="/Rhythmyx/rx_resources/css/templates.css" rel="stylesheet" type="text/css"/>
	<link href="/Rhythmyx/rx_resources/css/${rx:getUserCurrentLocale()}/templates.css" rel="stylesheet" type="text/css"/>
	<link href="/Rhythmyx/sys_resources/css/tabs.css" rel="stylesheet" type="text/css"/>
</head>
<body>
	<rxb:tabs/>
</body>
</html>
